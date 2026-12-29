// The words for a Mac, in place of those for Windows. Loaded after all languages; does nothing on Windows.
if (MAC) {
  const OWN = {
    en: { system: 'As in macOS', keyBad: 'Press two of Control, Option and Shift together with a letter.', micFail: "The microphone couldn't be opened. Check that it's connected, and that Gariki is turned on in System Settings > Privacy & Security > Microphone.", seeName: 'Screen recording', seeOk: 'Allowed', seeNo: 'The AI can only see your screen when macOS allows it. Turn on Gariki in System Settings > Privacy & Security > Screen & System Audio Recording, then open Gariki again.', seeOpen: 'Open System Settings', seeAgain: 'Reopen Gariki' },
    ko: { system: 'macOS 설정대로', keyBad: 'Control, Option, Shift 중 두 개와 글자 하나를 함께 누르세요.', micFail: '마이크를 열지 못했습니다. 마이크가 연결됐는지, 시스템 설정 > 개인정보 보호 및 보안 > 마이크에서 Gariki가 켜져 있는지 확인하세요.', seeName: '화면 기록 권한', seeOk: '허용됨', seeNo: 'macOS에서 허용해야 AI가 화면을 볼 수 있습니다. 시스템 설정 > 개인정보 보호 및 보안 > 화면 및 시스템 오디오 녹음에서 Gariki를 켠 다음, Gariki를 다시 여세요.', seeOpen: '시스템 설정 열기', seeAgain: 'Gariki 다시 열기' },
    ja: { system: 'macOSに合わせる', keyBad: 'Control、Option、Shiftのうち2つと文字キーを一緒に押してください。', micFail: 'マイクを開けませんでした。接続状態を確認し、「システム設定 > プライバシーとセキュリティ > マイク」でGarikiがオンになっているか確認してください。', seeName: '画面収録の許可', seeOk: '許可済み', seeNo: 'AIに画面を見せるには、macOSの許可が必要です。「システム設定 > プライバシーとセキュリティ > 画面収録とシステムオーディオ録音」でGarikiをオンにしてから、Garikiを開き直してください。', seeOpen: 'システム設定を開く', seeAgain: 'Garikiを開き直す' },
    es: { system: 'Como macOS', keyBad: 'Presiona dos de Control, Option y Shift junto con una letra.', micFail: 'No se pudo abrir el micrófono. Comprueba que esté conectado y que Gariki esté activado en Configuración del Sistema > Privacidad y seguridad > Micrófono.', seeName: 'Grabación de pantalla', seeOk: 'Permitida', seeNo: 'La IA solo puede ver tu pantalla si macOS lo permite. Activa Gariki en Configuración del Sistema > Privacidad y seguridad > Grabación de pantalla y audio del sistema, y vuelve a abrir Gariki.', seeOpen: 'Abrir Configuración del Sistema', seeAgain: 'Volver a abrir Gariki' },
    fr: { system: 'Comme macOS', keyBad: 'Appuyez sur deux touches parmi Control, Option et Maj avec une lettre.', micFail: 'Impossible d’ouvrir le microphone. Vérifiez qu’il est branché et que Gariki est activé dans Réglages Système > Confidentialité et sécurité > Microphone.', seeName: 'Enregistrement de l’écran', seeOk: 'Autorisé', seeNo: 'L’IA ne peut voir votre écran que si macOS l’autorise. Activez Gariki dans Réglages Système > Confidentialité et sécurité > Enregistrement de l’écran et de l’audio système, puis rouvrez Gariki.', seeOpen: 'Ouvrir Réglages Système', seeAgain: 'Rouvrir Gariki' },
    de: { system: 'Wie macOS', keyBad: 'Drücke zwei von Control, Option und Shift zusammen mit einem Buchstaben.', micFail: 'Das Mikrofon konnte nicht geöffnet werden. Prüfe, ob es angeschlossen ist und ob Gariki unter Systemeinstellungen > Datenschutz & Sicherheit > Mikrofon eingeschaltet ist.', seeName: 'Bildschirmaufnahme', seeOk: 'Erlaubt', seeNo: 'Die KI kann deinen Bildschirm nur sehen, wenn macOS es erlaubt. Schalte Gariki unter Systemeinstellungen > Datenschutz & Sicherheit > Bildschirm- & Systemaudioaufnahme ein und öffne Gariki dann neu.', seeOpen: 'Systemeinstellungen öffnen', seeAgain: 'Gariki neu öffnen' },
    pt: { system: 'Igual ao macOS', keyBad: 'Pressione duas teclas entre Control, Option e Shift junto com uma letra.', micFail: 'Não foi possível abrir o microfone. Confira se ele está conectado e se o Gariki está ativado em Ajustes do Sistema > Privacidade e Segurança > Microfone.', seeName: 'Gravação de tela', seeOk: 'Permitida', seeNo: 'A IA só pode ver sua tela se o macOS permitir. Ative o Gariki em Ajustes do Sistema > Privacidade e Segurança > Gravação de Tela e do Áudio do Sistema e abra o Gariki de novo.', seeOpen: 'Abrir Ajustes do Sistema', seeAgain: 'Abrir o Gariki de novo' },
  };
  const WORDS = [[/(Ctrl|Strg)\+V/g, 'Cmd+V'], [/\b(Ctrl|Strg)\b/g, 'Option'], [/\bPC가/g, 'Mac이'], [/\bPC\b/g, 'Mac'], [/\bWindows\b/g, 'macOS']];
  const say = (s) => WORDS.reduce((t, [re, w]) => t.replace(re, w), s);
  // What a sentence is filled with (titles, file names) stays as it is.
  const told = (f) => (...a) => {
    const own = a.filter((x) => typeof x === 'string' && x), r = f(...a);
    return typeof r !== 'string' ? turn(r) : own.reduce((s, x, i) => s.replaceAll(String.fromCharCode(0xe000 + i), () => x), say(own.reduce((s, x, i) => s.replaceAll(x, String.fromCharCode(0xe000 + i)), r)));
  };
  const turn = (v) => (typeof v === 'string' ? say(v) : typeof v === 'function' ? told(v) : Array.isArray(v) ? v.map(turn) : v && Object.getPrototypeOf(v) === Object.prototype ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, turn(x)])) : v);
  for (const [lang, own] of Object.entries(OWN)) {
    const { windows } = TEXT[lang], t = turn(TEXT[lang]); // "windows": those on the screen, not the system
    const { system, ...rest } = own; Object.assign(t, rest, { windows });
    t.opt.theme[1][0][1] = system;
    t.opt.hold[1] = [['Alt', 'Option'], ...t.opt.hold[1].filter(([k]) => k !== 'Control')]; // Ctrl with a click is a right click there
    TEXT[lang] = t;
  }
}
