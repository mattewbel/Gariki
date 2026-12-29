; The steps of the setup, in the language of Windows (English for one we do not have).
; One question less than usual: always for this account only, so Windows never asks for an administrator.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "$(gkHello)"
  !define MUI_WELCOMEPAGE_TEXT "$(gkHelloText)"
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW gkSayInstall
  !insertmacro MUI_PAGE_WELCOME
  ; The next page installs, so the button says so.
  Function gkSayInstall
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:$(^InstallBtn)"
  FunctionEnd
!macroend

!macro customFinishPage
  Function StartApp
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
  FunctionEnd
  Function gkMakeIcon
    ${ifNot} ${FileExists} "$newDesktopLink"
      CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
      ClearErrors
      WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
    ${endIf}
  FunctionEnd
  !define MUI_FINISHPAGE_TITLE "$(gkDone)"
  !define MUI_FINISHPAGE_TEXT "$(gkDoneText)"
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_TEXT "$(gkRun)"
  !define MUI_FINISHPAGE_RUN_FUNCTION StartApp
  !define MUI_FINISHPAGE_SHOWREADME ""
  !define MUI_FINISHPAGE_SHOWREADME_TEXT "$(gkIcon)"
  !define MUI_FINISHPAGE_SHOWREADME_FUNCTION gkMakeIcon
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW gkFindShow
  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE gkIconLeave
  !insertmacro MUI_PAGE_FINISH
  ; The setup makes the desktop icon by itself. Unticked, it goes again; ticked, it comes back for someone who had deleted it.
  ; The same with the Start menu, which is where Windows search finds an app. An update leaves it as it is.
  Var gkFindBox
  Function gkFindShow
    ${NSD_CreateCheckbox} 120u 130u 195u 10u "$(gkFind)"
    Pop $gkFindBox
    SetCtlColors $gkFindBox "${MUI_TEXTCOLOR}" "${MUI_BGCOLOR}"
    ${NSD_Check} $gkFindBox
  FunctionEnd
  Function gkIconLeave
    ${NSD_GetState} $gkFindBox $0
    ${if} $0 != ${BST_CHECKED}
      WinShell::UninstShortcut "$newStartMenuLink"
      Delete "$newStartMenuLink"
      StrCpy $launchLink "$appExe"
    ${elseIfNot} ${FileExists} "$newStartMenuLink" ; it was unticked the last time
      CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
      ClearErrors
      WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
    ${endIf}
    ${NSD_GetState} $mui.FinishPage.ShowReadme $0
    ${if} $0 != ${BST_CHECKED}
      WinShell::UninstShortcut "$newDesktopLink"
      Delete "$newDesktopLink"
      System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'
    ${endIf}
  FunctionEnd
!macroend

!macro customUnWelcomePage
  !define MUI_WELCOMEPAGE_TEXT "$(gkGone)"
  !insertmacro MUI_UNPAGE_WELCOME
!macroend

!macro customHeader
  !ifndef BUILD_UNINSTALLER
    LangString gkHello ${LANG_ENGLISH} "Install Gariki"
    LangString gkHelloText ${LANG_ENGLISH} "This installs Gariki ${VERSION} on this PC, for your Windows account only.$\r$\n$\r$\nGariki will appear in the Start menu and in Windows search. You can change that, and add a desktop icon, at the end.$\r$\n$\r$\nPress Install to begin."
    LangString gkDone ${LANG_ENGLISH} "Gariki is installed"
    LangString gkDoneText ${LANG_ENGLISH} "Press Finish to use what is ticked below."
    LangString gkRun ${LANG_ENGLISH} "Open Gariki now"
    LangString gkFind ${LANG_ENGLISH} "Add Gariki to the Start menu and Windows search"
    LangString gkIcon ${LANG_ENGLISH} "Add an icon to the desktop"
    LangString gkHello ${LANG_KOREAN} "Gariki를 설치할까요?"
    LangString gkHelloText ${LANG_KOREAN} "Gariki ${VERSION} 버전을 이 PC에 설치합니다. 지금 쓰는 Windows 계정에만 설치됩니다.$\r$\n$\r$\n시작 메뉴와 Windows 검색에 등록할지, 바탕화면에 아이콘을 만들지는 마지막 단계에서 고를 수 있습니다.$\r$\n$\r$\n시작하려면 [설치]를 누르세요."
    LangString gkDone ${LANG_KOREAN} "설치가 끝났습니다"
    LangString gkDoneText ${LANG_KOREAN} "아래에서 원하는 것을 고르고 [마침]을 누르세요."
    LangString gkRun ${LANG_KOREAN} "지금 Gariki 열기"
    LangString gkFind ${LANG_KOREAN} "시작 메뉴와 Windows 검색에 등록하기"
    LangString gkIcon ${LANG_KOREAN} "바탕화면에 아이콘 만들기"
    LangString gkHello ${LANG_JAPANESE} "Gariki をインストールしますか？"
    LangString gkHelloText ${LANG_JAPANESE} "Gariki ${VERSION} をこの PC にインストールします。現在の Windows アカウントのみにインストールされます。$\r$\n$\r$\nスタート メニューと Windows の検索に登録するか、デスクトップにアイコンを作成するかは、最後の画面で選べます。$\r$\n$\r$\nインストールを始めるには [インストール] をクリックしてください。"
    LangString gkDone ${LANG_JAPANESE} "インストールが完了しました"
    LangString gkDoneText ${LANG_JAPANESE} "下の項目を選んで「完了」をクリックしてください。"
    LangString gkRun ${LANG_JAPANESE} "今すぐ Gariki を開く"
    LangString gkFind ${LANG_JAPANESE} "スタート メニューと Windows の検索に登録する"
    LangString gkIcon ${LANG_JAPANESE} "デスクトップにアイコンを作成する"
    LangString gkHello ${LANG_SPANISHINTERNATIONAL} "Instalar Gariki"
    LangString gkHelloText ${LANG_SPANISHINTERNATIONAL} "Se instalará Gariki ${VERSION} en este PC, solo para tu cuenta de Windows.$\r$\n$\r$\nGariki aparecerá en el menú Inicio y en la búsqueda de Windows. Al final podrás cambiarlo y crear un icono en el escritorio.$\r$\n$\r$\nHaz clic en Instalar para empezar."
    LangString gkDone ${LANG_SPANISHINTERNATIONAL} "Gariki se ha instalado"
    LangString gkDoneText ${LANG_SPANISHINTERNATIONAL} "Elige abajo lo que quieras y haz clic en Terminar."
    LangString gkRun ${LANG_SPANISHINTERNATIONAL} "Abrir Gariki ahora"
    LangString gkFind ${LANG_SPANISHINTERNATIONAL} "Agregar al menú Inicio y a la búsqueda de Windows"
    LangString gkIcon ${LANG_SPANISHINTERNATIONAL} "Añadir un icono al escritorio"
    LangString gkHello ${LANG_FRENCH} "Installer Gariki"
    LangString gkHelloText ${LANG_FRENCH} "Gariki ${VERSION} va être installé sur ce PC, pour votre compte Windows uniquement.$\r$\n$\r$\nGariki sera ajouté au menu Démarrer et à la recherche Windows. Vous pourrez modifier ce choix et créer une icône sur le Bureau à la fin.$\r$\n$\r$\nCliquez sur Installer pour commencer."
    LangString gkDone ${LANG_FRENCH} "Gariki est installé"
    LangString gkDoneText ${LANG_FRENCH} "Choisissez ci-dessous ce que vous voulez, puis cliquez sur Fermer."
    LangString gkRun ${LANG_FRENCH} "Ouvrir Gariki maintenant"
    LangString gkFind ${LANG_FRENCH} "Ajouter au menu Démarrer et à la recherche Windows"
    LangString gkIcon ${LANG_FRENCH} "Ajouter une icône sur le Bureau"
    LangString gkHello ${LANG_GERMAN} "Gariki installieren"
    LangString gkHelloText ${LANG_GERMAN} "Gariki ${VERSION} wird auf diesem PC installiert, nur für dein Windows-Konto.$\r$\n$\r$\nGariki erscheint im Startmenü und in der Windows-Suche. Im letzten Schritt kannst du das ändern und auf Wunsch ein Desktopsymbol hinzufügen.$\r$\n$\r$\nKlicke auf Installieren, um zu beginnen."
    LangString gkDone ${LANG_GERMAN} "Gariki ist installiert"
    LangString gkDoneText ${LANG_GERMAN} "Wähle unten aus, was du möchtest, und klicke auf „Fertigstellen“."
    LangString gkRun ${LANG_GERMAN} "Gariki jetzt öffnen"
    LangString gkFind ${LANG_GERMAN} "Zum Startmenü und zur Windows-Suche hinzufügen"
    LangString gkIcon ${LANG_GERMAN} "Desktopsymbol hinzufügen"
    LangString gkHello ${LANG_PORTUGUESEBR} "Instalar o Gariki"
    LangString gkHelloText ${LANG_PORTUGUESEBR} "O Gariki ${VERSION} será instalado neste PC, somente para a sua conta do Windows.$\r$\n$\r$\nO Gariki aparecerá no menu Iniciar e na pesquisa do Windows. No final, você pode mudar isso e adicionar um ícone à área de trabalho.$\r$\n$\r$\nClique em Instalar para começar."
    LangString gkDone ${LANG_PORTUGUESEBR} "O Gariki foi instalado"
    LangString gkDoneText ${LANG_PORTUGUESEBR} "Escolha abaixo o que você quer e clique em Concluir."
    LangString gkRun ${LANG_PORTUGUESEBR} "Abrir o Gariki agora"
    LangString gkFind ${LANG_PORTUGUESEBR} "Adicionar ao menu Iniciar e à pesquisa do Windows"
    LangString gkIcon ${LANG_PORTUGUESEBR} "Adicionar ícone à área de trabalho"
  !else
    LangString gkGone ${LANG_ENGLISH} "This removes Gariki from this PC.$\r$\n$\r$\nIts settings, conversation history and downloaded voice files are deleted too. Your AI sessions and projects stay as they are."
    LangString gkGone ${LANG_KOREAN} "이 PC에서 Gariki를 제거합니다.$\r$\n$\r$\n설정, 대화 기록, 내려받은 음성 파일도 함께 지워집니다. AI 세션과 작업 폴더는 그대로 남습니다."
    LangString gkGone ${LANG_JAPANESE} "この PC から Gariki をアンインストールします。$\r$\n$\r$\n設定、会話の履歴、ダウンロードした音声ファイルも削除されます。AI のセッションと作業フォルダーはそのまま残ります。"
    LangString gkGone ${LANG_SPANISHINTERNATIONAL} "Se desinstalará Gariki de este PC.$\r$\n$\r$\nTambién se eliminarán su configuración, el historial de conversaciones y los archivos de voz descargados. Tus sesiones de IA y tus proyectos permanecen intactos."
    LangString gkGone ${LANG_FRENCH} "Gariki va être désinstallé de ce PC.$\r$\n$\r$\nSes paramètres, l’historique des conversations et les fichiers vocaux téléchargés seront aussi supprimés. Vos sessions d’IA et vos projets restent inchangés."
    LangString gkGone ${LANG_GERMAN} "Gariki wird von diesem PC deinstalliert.$\r$\n$\r$\nGarikis Einstellungen, der Gesprächsverlauf und heruntergeladene Sprachdateien werden ebenfalls gelöscht. Deine KI-Sitzungen und Projekte bleiben unverändert."
    LangString gkGone ${LANG_PORTUGUESEBR} "O Gariki será desinstalado deste PC.$\r$\n$\r$\nAs configurações do Gariki, o histórico de conversas e os arquivos de voz baixados também serão excluídos. Suas sessões de IA e seus projetos continuam como estão."
  !endif
!macroend

; The updater keeps a copy of the installer outside the app folder: take it along on a real uninstall, not on an update.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    RMDir /r "$LOCALAPPDATA\gariki-updater"
  ${endIf}
!macroend
