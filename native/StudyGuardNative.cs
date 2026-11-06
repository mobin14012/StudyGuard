using System;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Diagnostics;
using System.Threading;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Management;
using System.Collections.Generic;
using System.Security.AccessControl;
using System.Security.Principal;
using Microsoft.Win32;

class StudyGuardNative {
  static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 65536 };
  static readonly object OutputLock = new object();
  static volatile bool Suspended = false;
  static volatile bool SessionLocked = false;
  static string LogFile { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StudyGuard", "native-host.log"); } }
  static void Log(string message) {
    try {
      Directory.CreateDirectory(Path.GetDirectoryName(LogFile));
      var file=LogFile;
      if(File.Exists(file) && new FileInfo(file).Length > 1024*1024) {
        try { if(File.Exists(file+".old")) File.Delete(file+".old"); File.Move(file,file+".old"); } catch {}
      }
      File.AppendAllText(file, DateTime.UtcNow.ToString("o") + " " + message + Environment.NewLine);
    } catch {}
  }
  static bool ParentAlive(int pid) {
    if(pid<=0) return true;
    try { using(var process=Process.GetProcessById(pid)) return !process.HasExited; } catch { return false; }
  }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr handle, uint flags, StringBuilder path, ref uint size);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern int GetPackageFamilyName(IntPtr handle, ref uint length, StringBuilder name);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
  [DllImport("user32.dll", SetLastError=true)] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
  [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  static Dictionary<string,object> Identity(uint pid) {
    string exe = "", package = "";
    IntPtr h = OpenProcess(0x1000, false, pid);
    if(h != IntPtr.Zero) try {
      uint n = 32768; var b = new StringBuilder((int)n);
      if(QueryFullProcessImageName(h,0,b,ref n)) exe=b.ToString();
      n=0; GetPackageFamilyName(h,ref n,null);
      if(n>0 && n<32768) { b=new StringBuilder((int)n); if(GetPackageFamilyName(h,ref n,b)==0) package=b.ToString(); }
    } finally { CloseHandle(h); }
    return new Dictionary<string,object> { {"pid",pid}, {"path",exe}, {"package",package} };
  }
  static bool DesktopLocked() {
    if(SessionLocked) return true;
    IntPtr d=OpenInputDesktop(0,false,0x0100);
    if(d==IntPtr.Zero) return true;
    try { return false; } finally { CloseDesktop(d); }
  }
  static void Emit(object value) { lock(OutputLock) { Console.WriteLine(Json.Serialize(value)); Console.Out.Flush(); } }
  static void Monitor(string[] args) {
    int parent=0; if(args.Length>1) int.TryParse(args[1], out parent);
    Log("Native monitor started for parent " + parent);
    SystemEvents.SessionSwitch += delegate(object sender, SessionSwitchEventArgs e) { if(e.Reason==SessionSwitchReason.SessionLock || e.Reason==SessionSwitchReason.SessionLogoff || e.Reason==SessionSwitchReason.RemoteDisconnect || e.Reason==SessionSwitchReason.ConsoleDisconnect) SessionLocked=true; if(e.Reason==SessionSwitchReason.SessionUnlock || e.Reason==SessionSwitchReason.ConsoleConnect || e.Reason==SessionSwitchReason.RemoteConnect) SessionLocked=false; Sample(); };
    SystemEvents.PowerModeChanged += delegate(object sender, PowerModeChangedEventArgs e) { if(e.Mode==PowerModes.Suspend) Suspended=true; if(e.Mode==PowerModes.Resume) Suspended=false; Sample(); };
    int ticks=0;
    while(true) {
      if(++ticks % 20 == 0 && !ParentAlive(parent)) { Log("Native monitor parent exited; stopping"); return; }
      Sample(); Thread.Sleep(100);
    }
  }
  static void Sample() {
    try {
      IntPtr hwnd=GetForegroundWindow(); uint pid; GetWindowThreadProcessId(hwnd,out pid);
      var obj=Identity(pid); var info=new LASTINPUTINFO { cbSize=(uint)Marshal.SizeOf(typeof(LASTINPUTINFO)) };
      bool input=GetLastInputInfo(ref info);
      obj["type"]="activity"; obj["hwnd"]=hwnd.ToInt64().ToString();
      obj["idleMs"]=input ? (object)unchecked((uint)Environment.TickCount-info.dwTime) : (object)uint.MaxValue;
      obj["locked"]=DesktopLocked(); obj["suspended"]=Suspended; Emit(obj);
    } catch(Exception e) { Emit(new {type="error", error=e.Message}); }
  }
  static void Apps() {
    var all=new Dictionary<string,Dictionary<string,object>>(StringComparer.OrdinalIgnoreCase);
    foreach(Process p in Process.GetProcesses()) try { var a=Identity((uint)p.Id); string exe=(string)a["path"]; if(exe.Length>0) { a["name"]=Path.GetFileNameWithoutExtension(exe); all[exe]=a; } } catch {} finally { p.Dispose(); }
    foreach(RegistryKey root in new [] { Registry.CurrentUser, Registry.LocalMachine }) {
      foreach(string branch in new [] { @"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths", @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths", @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall", @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall" }) {
        using(var key=root.OpenSubKey(branch)) { if(key==null) continue; foreach(string sub in key.GetSubKeyNames()) try { using(var child=key.OpenSubKey(sub)) {
          bool uninstall=branch.EndsWith("Uninstall"); string exe=Convert.ToString(child.GetValue(uninstall ? "DisplayIcon" : ""));
          if(exe.StartsWith("\"")) { int end=exe.IndexOf('"',1); exe=end>0 ? exe.Substring(1,end-1) : ""; } else { int comma=exe.LastIndexOf(','); if(comma>0) exe=exe.Substring(0,comma); }
          exe=Environment.ExpandEnvironmentVariables(exe.Trim());
          if(File.Exists(exe) && exe.EndsWith(".exe",StringComparison.OrdinalIgnoreCase) && !all.ContainsKey(exe)) all[exe]=new Dictionary<string,object> { {"path",exe}, {"package",""}, {"name",uninstall ? Convert.ToString(child.GetValue("DisplayName",Path.GetFileNameWithoutExtension(exe))) : Path.GetFileNameWithoutExtension(exe)} };
        }} catch {} }
      }
    }
    Emit(new {apps=all.Values});
  }
  static uint BrowserAncestor() {
    uint pid=(uint)Process.GetCurrentProcess().Id;
    for(int i=0;i<12;i++) {
      using(var query=new ManagementObjectSearcher("SELECT ParentProcessId FROM Win32_Process WHERE ProcessId="+pid)) {
        uint next=0; foreach(ManagementObject result in query.Get()) { next=(uint)result["ParentProcessId"]; result.Dispose(); }
        if(next==0 || next==pid) break; pid=next;
      }
      string exe=(string)Identity(pid)["path"]; string name=Path.GetFileName(exe);
      if(String.Equals(name,"chrome.exe",StringComparison.OrdinalIgnoreCase) || String.Equals(name,"msedge.exe",StringComparison.OrdinalIgnoreCase)) return pid;
    }
    return 0;
  }
  static byte[] ReadExact(Stream input,int n) { var buffer=new byte[n]; int at=0; while(at<n) { int got=input.Read(buffer,at,n-at); if(got==0) return null; at+=got; } return buffer; }
  static void Native(string origin) {
    string cfg=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"StudyGuard","bridge.cfg");
    string[] lines=File.ReadAllLines(cfg);
    string normalizedOrigin=(origin ?? "").TrimEnd('/');
    if(lines.Length<4 || (normalizedOrigin!=lines[2].TrimEnd('/') && normalizedOrigin!=lines[3].TrimEnd('/'))) throw new Exception("Extension origin not allowed: " + origin);
    Log("Native host started for " + normalizedOrigin);
    uint pid=BrowserAncestor(); if(pid==0) throw new Exception("Browser parent not found");
    using(var pipe=new NamedPipeClientStream(".",lines[0],PipeDirection.InOut,PipeOptions.Asynchronous)) {
      pipe.Connect(5000); var writer=new StreamWriter(pipe,new UTF8Encoding(false),4096,true) {AutoFlush=true};
      writer.WriteLine(Json.Serialize(new {type="hello",token=lines[1],origin=normalizedOrigin + "/",pid=pid}));
      var output=Console.OpenStandardOutput();
      var thread=new Thread(delegate() { try { var reader=new StreamReader(pipe,Encoding.UTF8,false,4096,true); string line; while((line=reader.ReadLine())!=null) { byte[] data=Encoding.UTF8.GetBytes(line); if(data.Length>65536) break; output.Write(BitConverter.GetBytes(data.Length),0,4); output.Write(data,0,data.Length); output.Flush(); } } catch {} finally { Environment.Exit(0); } }); thread.IsBackground=true; thread.Start();
      var input=Console.OpenStandardInput();
      while(true) { byte[] header=ReadExact(input,4); if(header==null) break; int n=BitConverter.ToInt32(header,0); if(n<2 || n>65536) break; byte[] data=ReadExact(input,n); if(data==null) break; string json=Encoding.UTF8.GetString(data); Json.DeserializeObject(json); writer.WriteLine(json); }
    }
  }
  static void Secure(string dir) {
    var sid=WindowsIdentity.GetCurrent().User;
    var acl=new DirectorySecurity(); acl.SetAccessRuleProtection(true,false); acl.SetOwner(sid);
    acl.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));
    acl.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.LocalSystemSid,null),FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));
    Directory.SetAccessControl(dir,acl);
  }
  static int Main(string[] args) {
    try {
      if(args.Length>0 && args[0]=="--monitor") Monitor(args);
      else if(args.Length>0 && args[0]=="--apps") Apps();
      else if(args.Length>1 && args[0]=="--identity") Emit(Identity(uint.Parse(args[1])));
      else if(args.Length>1 && args[0]=="--secure") Secure(args[1]);
      else if(args.Length>0 && args[0].StartsWith("chrome-extension://")) Native(args[0]);
      else throw new Exception("Unsupported arguments");
      return 0;
    } catch(Exception e) { Log("Native host failed: " + e.ToString()); Console.Error.WriteLine(e.Message); return 1; }
  }
}
