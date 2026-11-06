!macro customUnInstall
  DeleteRegKey HKCU "Software\Google\Chrome\NativeMessagingHosts\com.studyguard.bridge"
  DeleteRegKey HKCU "Software\Microsoft\Edge\NativeMessagingHosts\com.studyguard.bridge"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "StudyGuard"
  Delete "$LOCALAPPDATA\StudyGuard\bridge.cfg"
  Delete "$LOCALAPPDATA\StudyGuard\chrome-host.json"
  Delete "$LOCALAPPDATA\StudyGuard\edge-host.json"
!macroend
