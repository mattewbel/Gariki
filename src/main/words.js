// What the main program says and reads aloud, in every language. The texts on the screen are in ui/lang/.
// name: for the AI. read: how signs are spoken. say: our own sentences. hear: what people answer (Korean and English have rules of their own in permit.js).
const words = {
  ko: {
    name: 'Korean', read: { and: '그리고', to: '에서 ', gap: ' ', color: '색상 코드', unit: { px: '픽셀', rem: '렘', em: '이엠', ms: '밀리초', percent: '퍼센트', dp: '디피', pt: '포인트' } },
    say: {
      move: "Gariki를 응용 프로그램 폴더로 옮긴 뒤 다시 열어 주세요. 내려받은 자리에서는 macOS가 Gariki를 임시 위치에서 실행해서, 허용한 권한이 남지 않습니다.",
      search: (d) => `웹에서 "${d}" 검색을 하려고 해요.`, fetch: (d) => `${d} 웹 페이지를 열려고 해요.`, read: (d) => `${d} 파일을 읽으려고 해요.`, edit: (d) => `${d} 파일을 고치려고 해요.`, command: () => '명령을 실행하려고 해요.', tool: (d) => `${d} 도구를 쓰려고 해요.`,
      ask: '허용 또는 거부라고 말씀하세요.', click: '중요한 작업이라 화면에서 눌러 주세요.', end: '최종 목록을 보여드릴까요? 아니면 바로 작업에 들어갈까요?', which: '목록 보기와 바로 작업 중 어느 쪽인지 다시 말씀해 주세요.', goOn: '네, 계속 말씀하세요.', later: '찾아볼 게 많아서 시간이 더 걸려요. 나머지는 피드백이 끝난 뒤에 할까요? 지금 계속 찾으려면 계속이라고 말씀하세요.', still: '네, 계속 찾아볼게요.', tidy: (a) => `${a} 요청으로 세션을 압축하고 있어요. 1분 넘게 걸릴 수 있어요. 하신 말씀은 기억하고 있어요.`,
      does: {
        remove: '파일이나 폴더를 지우는 명령이 들어 있습니다.', undo: 'Git에 저장된 상태로 되돌리거나 바꾸는 명령이 들어 있습니다. 저장하지 않은 수정이 사라질 수 있습니다.', send: '인터넷에 올리거나 배포하는 명령이 들어 있습니다.', stop: '실행 중인 프로그램을 끄는 명령이 들어 있습니다.', system: '컴퓨터 설정이나 권한을 바꾸는 명령이 들어 있습니다.', install: '필요한 프로그램을 인터넷에서 내려받아 설치합니다.', net: '인터넷에 연결하는 명령이 들어 있습니다.',
        outside: '이 프로젝트 폴더 밖의 파일을 다룹니다.', secret: '비밀번호나 키가 들어 있을 수 있는 파일을 봅니다. 허용하면 그 내용이 AI에 전달됩니다.', look: '파일 내용이나 목록을 살펴보기만 합니다.', check: '프로젝트를 검사하거나 빌드합니다.', read: '프로젝트 안의 파일을 읽습니다.', edit: '프로젝트 안의 파일을 고칩니다.', tool: 'AI에 연결된 다른 도구를 씁니다. 무엇인지 확실하지 않으면 거부하세요.', unknown: '무엇을 하는 명령인지 자동으로 알 수 없습니다. 확실하지 않으면 거부하세요.',
      },
    },
  },
  en: {
    name: 'English', read: { and: 'and', to: ' to ', gap: ' ', color: 'that colour code', unit: { px: 'pixels', rem: 'rem', em: 'em', ms: 'milliseconds', percent: 'percent', dp: 'D P', pt: 'points' } },
    say: {
      move: "Move Gariki to the Applications folder, then open it again. Where it is now, macOS runs it from a temporary place and forgets the permissions you give it.",
      search: (d) => `I want to search the web for "${d}".`, fetch: (d) => `I want to open the web page ${d}.`, read: (d) => `I want to read ${d}.`, edit: (d) => `I want to change ${d}.`, command: () => 'I want to run a command.', tool: (d) => `I want to use ${d}.`,
      ask: 'Say allow or deny.', click: 'This one matters, so please click on the screen.', end: 'Shall I show you the final list, or start the work right away?', which: 'Please say it once more: show the list, or start right away?', goOn: 'Okay, go on.', later: 'There is a lot to look up, so this will take a while longer. Shall I do the rest after the feedback? To go on now, say continue.', still: 'Okay, I will keep looking.', tidy: (a) => `${a} is compacting the session. It might take over a minute. I still remember what you said.`,
      does: {
        remove: 'It contains a command that deletes files or folders.', undo: 'It contains a Git command that goes back to or changes a saved state. Unsaved changes can be lost.', send: 'It contains a command that uploads or publishes something.', stop: 'It contains a command that closes running programs.', system: "It contains a command that changes the computer's settings or permissions.", install: 'It downloads and installs programs from the internet.', net: 'It contains a command that connects to the internet.',
        outside: 'It works with files outside this project folder.', secret: 'It opens a file that may hold passwords or keys. If you allow it, the AI gets what is in it.', look: 'It only looks at files or lists them.', check: 'It tests or builds the project.', read: 'It reads a file in the project.', edit: 'It changes a file in the project.', tool: "It uses another tool connected to the AI. Deny it if you don't know what it is.", unknown: "We can't tell what this command does. Deny it if you're not sure.",
      },
    },
  },
  ja: {
    name: 'Japanese',
    read: { and: 'と', to: 'から', gap: '', color: 'そのカラーコード', unit: { px: 'ピクセル', rem: 'レム', em: 'エム', ms: 'ミリ秒', percent: 'パーセント', dp: 'ディーピー', pt: 'ポイント' } },
    say: {
      move: "Garikiを「アプリケーション」フォルダに移動してから、もう一度開いてください。今の場所ではmacOSが一時的な場所から実行するため、許可した権限が残りません。",
      search: (d) => `ウェブで「${d}」を検索したいです。`, fetch: (d) => `ウェブページの${d}を開きたいです。`, read: (d) => `${d}を読み込みたいです。`, edit: (d) => `${d}を変更したいです。`, command: () => 'コマンドを実行したいです。', tool: (d) => `${d}を使いたいです。`,
      ask: '許可か拒否と言ってください。', click: '重要な操作なので、画面のボタンをクリックしてください。', end: '最終リストを表示しますか、それとも今すぐ作業を始めますか？', which: 'もう一度お願いします。リストを表示しますか、それともすぐ始めますか？', goOn: 'わかりました、続けましょう。', later: '調べることが多く、もう少し時間がかかります。残りはフィードバックの後にしましょうか？今続けるなら「続けて」と言ってください。', still: 'わかりました、このまま調べます。', tidy: (a) => `${a}がセッションを圧縮しています。1分以上かかることがあります。お話の内容は覚えています。`,
      does: {
        remove: 'ファイルやフォルダを削除するコマンドが含まれています。', undo: '保存した状態に戻したり変更したりするGitコマンドが含まれています。未保存の変更が消えることがあります。', send: '何かをアップロードしたり公開したりするコマンドが含まれています。', stop: '実行中のプログラムを終了するコマンドが含まれています。', system: 'パソコンの設定や権限を変更するコマンドが含まれています。', install: 'インターネットからプログラムをダウンロードしてインストールします。', net: 'インターネットに接続するコマンドが含まれています。',
        outside: 'このプロジェクトフォルダの外にあるファイルを扱います。', secret: 'パスワードやキーが入っている可能性のあるファイルを開きます。許可すると、その内容がAIに送られます。', look: 'ファイルを見たり一覧表示したりするだけです。', check: 'プロジェクトのテストやビルドを行います。', read: 'プロジェクト内のファイルを読みます。', edit: 'プロジェクト内のファイルを変更します。', tool: 'AIに接続された別のツールを使います。心当たりがなければ拒否してください。', unknown: 'このコマンドが何をするか判断できません。不安なら拒否してください。',
      },
    },
    hear: {
      lead: ['はい', 'うん', 'ええ', 'あー', 'あの', 'えー', 'えっと', 'えーと', 'じゃあ', 'では', 'じゃ', 'まあ', 'もう', 'とりあえず', 'まず', 'ちょっと', 'よし', 'そう'],
      tail: ['お願いします', 'おねがいします', 'お願い', 'おねがい', 'ください', '下さい', 'どうぞ', 'ね', 'よ', 'ぞ', 'さ'],
      allow: ['許可', 'きょか', '許可する', '許可します', '許可して', '許可です', '許可で', '許可だ', '許可してください', '許可していい', '許可して大丈夫', '許可し続ける', 'ずっと許可', 'これからも許可', '承認', 'しょうにん', '承認する', '承認します', '承認して', '承認です', '承認してください'], // the AI asked for permission: "Say allow or deny."
      deny: ['拒否', 'きょひ', '拒否します', '拒否する', '拒否して', '拒否です', '拒否で', '却下', 'きゃっか', '却下します', '却下する', '却下して', '許可しない', '許可しません', '許可できない', '許可できません', 'だめ', 'だめです', 'ダメ', 'ダメです', '駄目', 'やめて', 'やめてください', 'しないで', 'しないでください'],
      yes: ['はい', 'うん', 'ええ', 'そう', 'そうです', 'そうそう', 'オッケー', 'オーケー', 'ok', 'りょうかい', '了解', '了解です', 'わかりました', '分かりました', 'わかった', '分かった', 'いいよ', 'いいです', '大丈夫', 'だいじょうぶ'],
      no: ['いいえ', 'いえ', 'いや', 'ううん', 'まだ', 'まだです', 'まだある', 'まだあります', '続きがある', 'もう少し', 'もうちょっと', '待って', '待ってください', 'まって', 'ちょっと待って', 'ちょっとまって', '続ける', '続けます', '続けて', 'つづける'], // go on with the feedback
      end: ['終わり', 'おわり', '終わりです', 'おわりです', 'おしまい', 'おしまいです', '以上', 'いじょう', '以上です', 'ここまで', 'ここまでです', 'ここまでにします', 'フィードバック終了', 'フィードバックを終了', '終了', 'しゅうりょう', '終了します', '終了して', 'これで全部', 'これで全部です', 'これで終わり', 'これで終わりです', 'もうないです', '完了', 'かんりょう'], // the feedback is over
      list: ['リスト', '先にリストを見せて', '最終リストを見せて', '一覧', 'いちらん', 'リストで', 'リストの方', 'リストのほう', '一覧で', '一覧の方', 'リストを見せて', 'リスト見せて', 'リストを出して', 'リスト表示', 'リストを表示', 'リストを表示して', 'リストから', 'リストにして', 'リストをください', '先にリスト', 'まずリスト', '変更リスト', '最終リスト', '確認したい', '見せて', 'みせて', '一覧を見せて', '一覧を出して', '一覧表示', '一覧を表示して'], // answer to: "Shall I show you the final list, or start the work right away?"
      work: ['作業開始', '作業を開始', '作業を開始する', '作業を開始して', '作業を開始してください', '作業始めて', '作業を始めて', '作業を始める', '作業始めてください', '作業を始めてください', '作業して', '作業進めて', '作業を進めて', '作業を進めてください', '今すぐ作業', 'すぐ作業', '今すぐ始めて', 'すぐ始めて', '今すぐ作業を始めて', 'すぐ作業を始めて', 'すぐ作業して', 'このまま作業して', 'そのまま作業して'], // the other answer
      against: ['ないで', 'ません', 'ちゃだめ', 'しない', 'しません', 'しないで', 'だめ', 'ダメ', '駄目', 'まだ', '待って', 'まって', '後で', 'あとで', '保留', 'キャンセル', 'やめ', '止めて', '中止', 'ストップ', '始めない', 'やらない', 'いいえ', '違う', 'ちがう', '不要', 'いらない'], // parts of words that speak against starting the work now, wherever they stand in a sentence
    },
  },
  es: {
    name: 'Spanish',
    read: { and: 'y', to: ' a ', gap: ' ', color: 'ese código de color', unit: { px: 'píxeles', rem: 'rem', em: 'em', ms: 'milisegundos', percent: 'por ciento', dp: 'de pe', pt: 'puntos' } },
    say: {
      move: "Mueve Gariki a la carpeta Aplicaciones y vuelve a abrirlo. Donde está ahora, macOS lo ejecuta desde un lugar temporal y olvida los permisos que le das.",
      search: (d) => `Quiero buscar en la web «${d}».`, fetch: (d) => `Quiero abrir la página web ${d}.`, read: (d) => `Quiero leer ${d}.`, edit: (d) => `Quiero cambiar ${d}.`, command: () => 'Quiero ejecutar un comando.', tool: (d) => `Quiero usar ${d}.`,
      ask: 'Di permitir o denegar.', click: 'Esto es importante, así que haz clic en la pantalla.', end: '¿Te muestro la lista final o empiezo el trabajo ahora mismo?', which: 'Dilo una vez más, por favor: ¿mostrar la lista o empezar ya?', goOn: 'De acuerdo, sigue.', later: 'Hay mucho que buscar y va a tardar un poco más. ¿Dejo el resto para después de la revisión? Para seguir ahora, di continuar.', still: 'De acuerdo, sigo buscando.', tidy: (a) => `${a} está compactando la sesión. Puede tardar más de un minuto. Recuerdo lo que has dicho.`,
      does: {
        remove: 'Contiene un comando que borra archivos o carpetas.', undo: 'Contiene un comando de Git que vuelve a un estado guardado o lo cambia. Se pueden perder cambios sin guardar.', send: 'Contiene un comando que sube o publica algo.', stop: 'Contiene un comando que cierra programas en ejecución.', system: 'Contiene un comando que cambia la configuración o los permisos del equipo.', install: 'Descarga e instala programas desde internet.', net: 'Contiene un comando que se conecta a internet.',
        outside: 'Trabaja con archivos fuera de la carpeta de este proyecto.', secret: 'Abre un archivo que puede contener contraseñas o claves. Si lo permites, la IA recibe su contenido.', look: 'Solo mira archivos o los enumera.', check: 'Prueba o compila el proyecto.', read: 'Lee un archivo del proyecto.', edit: 'Cambia un archivo del proyecto.', tool: 'Usa otra herramienta conectada a la IA. Deniégala si no sabes qué es.', unknown: 'No se puede saber qué hace este comando. Deniégalo si no estás seguro.',
      },
    },
    hear: {
      lead: ['ok', 'okay', 'si', 'sí', 'bueno', 'pues', 'ahora', 'entonces', 'ya', 'vale', 'dale', 'va', 'solo', 'por favor', 'mejor', 'listo', 'mira', 'oye'],
      tail: ['por favor', 'porfa', 'ahora', 'ya', 'mismo', 'ahora mismo', 'de una vez', 'mejor', 'gracias'],
      allow: ['permitir', 'permítelo', 'permitelo', 'permitir esto', 'permitir esta vez', 'permitir siempre', 'seguir permitiendo', 'lo permito', 'te lo permito', 'doy permiso', 'te doy permiso', 'aprobar', 'lo apruebo', 'apruébalo', 'apruebalo', 'autorizar', 'autorizo', 'autorízalo', 'autorizalo', 'permitir acceso'],
      deny: ['denegar', 'deniégalo', 'deniegalo', 'denegado', 'lo deniego', 'rechazar', 'recházalo', 'rechazalo', 'rechazado', 'no permitir', 'no lo permito', 'no lo permitas', 'no lo hagas', 'no hagas eso', 'no autorizo', 'no lo autorizo', 'no apruebo', 'no lo apruebo', 'bloquear'],
      yes: ['sí', 'si', 'claro', 'dale', 'vale', 'ok', 'okay', 'bueno', 'por supuesto', 'ajá', 'aja', 'seguro', 'va', 'de acuerdo', 'sí claro', 'si claro'],
      no: ['no', 'todavía no', 'todavia no', 'aún no', 'aun no', 'espera', 'espérate', 'esperate', 'un momento', 'un segundo', 'aguanta', 'para', 'falta algo', 'faltan cosas', 'no todavía', 'no aún', 'no aun'],
      end: ['terminar revisión', 'terminar revision', 'terminar la revisión', 'terminar la revision', 'finalizar revisión', 'finalizar revision', 'eso es todo', 'eso sería todo', 'eso seria todo', 'ya está todo', 'ya esta todo', 'ya terminé', 'ya termine', 'ya acabé', 'ya acabe', 'hasta aquí', 'hasta aqui', 'listo por hoy', 'terminamos', 'cerrar revisión', 'cerrar revision', 'dejarlo aquí', 'dejarlo aqui', 'lo dejamos aquí', 'lo dejamos aqui'],
      list: ['muéstrame la lista', 'muestrame la lista', 'ver la lista', 'la lista', 'la lista primero', 'lista final', 'mostrar la lista', 'enséñame la lista', 'enseñame la lista', 'dame la lista', 'déjame ver la lista', 'dejame ver la lista', 'quiero ver la lista', 'mejor la lista', 'primero la lista', 'revisar la lista', 'lista'],
      work: ['empieza el trabajo', 'empezar el trabajo', 'empieza a trabajar', 'empezar a trabajar', 'comienza el trabajo', 'comenzar el trabajo', 'comienza a trabajar', 'comenzar a trabajar', 'ponte a trabajar', 'inicia el trabajo', 'iniciar el trabajo', 'haz el trabajo', 'haz los cambios', 'hacer los cambios', 'aplica los cambios', 'aplicar los cambios'],
      against: ['no', 'ni', 'nunca', 'jamás', 'nada', 'todavía', 'todavia', 'aún', 'aun', 'espera', 'espérate', 'esperate', 'aguanta', 'luego', 'después', 'despues', 'cancelar', 'cancela', 'detén', 'deten', 'detener', 'olvídalo', 'olvidalo', 'tampoco', 'pausa'],
    },
  },
  fr: {
    name: 'French',
    read: { and: 'et', to: ' à ', gap: ' ', color: 'ce code couleur', unit: { px: 'pixels', rem: 'rem', em: 'em', ms: 'millisecondes', percent: 'pour cent', dp: 'D P', pt: 'points' } },
    say: {
      move: "Déplacez Gariki dans le dossier Applications, puis ouvrez-le à nouveau. Là où il se trouve, macOS l’exécute depuis un emplacement temporaire et oublie les autorisations accordées.",
      search: (d) => `Je voudrais rechercher « ${d} » sur le web.`, fetch: (d) => `Je voudrais ouvrir la page web ${d}.`, read: (d) => `Je voudrais lire ${d}.`, edit: (d) => `Je voudrais modifier ${d}.`, command: () => 'Je voudrais exécuter une commande.', tool: (d) => `Je voudrais utiliser ${d}.`,
      ask: 'Dites autoriser ou refuser.', click: 'Cette action est importante, veuillez cliquer sur l’écran.', end: 'Voulez-vous voir la liste finale ou lancer le travail tout de suite ?', which: 'Pouvez-vous répéter : afficher la liste ou commencer tout de suite ?', goOn: 'D’accord, continuez.', later: 'Il y a beaucoup à chercher, cela va prendre encore un moment. Voulez-vous garder le reste pour après le retour ? Pour poursuivre maintenant, dites continuer.', still: 'D’accord, je continue à chercher.', tidy: (a) => `${a} compacte la session. Cela peut prendre plus d’une minute. Je n’ai pas oublié ce que vous avez dit.`,
      does: {
        remove: 'Elle contient une commande qui supprime des fichiers ou des dossiers.', undo: 'Elle contient une commande Git qui revient à un état enregistré ou le modifie. Les modifications non enregistrées peuvent être perdues.', send: 'Elle contient une commande qui met en ligne ou publie quelque chose.', stop: 'Elle contient une commande qui ferme des programmes en cours.', system: 'Elle contient une commande qui modifie des paramètres ou des autorisations de l’ordinateur.', install: 'Elle télécharge et installe des programmes depuis Internet.', net: 'Elle contient une commande qui se connecte à Internet.',
        outside: 'Elle agit sur des fichiers en dehors de ce dossier de projet.', secret: 'Elle ouvre un fichier qui peut contenir des mots de passe ou des clés. Si vous l’autorisez, l’IA en reçoit le contenu.', look: 'Elle se contente de consulter ou de lister des fichiers.', check: 'Elle teste ou compile le projet.', read: 'Elle lit un fichier du projet.', edit: 'Elle modifie un fichier du projet.', tool: 'Elle utilise un autre outil connecté à l’IA. Refusez si vous ne savez pas ce que c’est.', unknown: 'Impossible de savoir ce que fait cette commande. Refusez en cas de doute.',
      },
    },
    hear: {
      lead: ['ok', 'okay', 'oui', 'ouais', 'bon', 'ben', 'bah', 'alors', 'donc', 'là', 'juste', 'allez', 'voilà', 'vas y', 's il vous plaît', 's il te plaît'],
      tail: ['s il vous plaît', 's il te plaît', 'svp', 'merci', 'maintenant', 'là', 'tout de suite', 'ok', 'd accord', 'daccord', 'voilà'],
      allow: ['autoriser', 'autorise', 'autorisez', 'j autorise', 'jautorise', 'je l autorise', 'je lautorise', 'autoriser ça', 'autorise ça', 'autorisez ça', 'autorise le', 'autorisez le', 'approuver', 'approuve', 'approuvez', 'j approuve', 'japprouve', 'toujours autoriser', 'continuer à autoriser'],
      deny: ['refuser', 'refuse', 'refusez', 'je refuse', 'refuse ça', 'refusez ça', 'refuse le', 'refusez le', 'ne pas autoriser', 'n autorise pas', 'nautorise pas', 'n autorisez pas', 'ne l autorise pas', 'ne l autorisez pas', 'interdire', 'rejeter', 'fais pas ça', 'ne fais pas ça', 'faites pas ça', 'ne faites pas ça', 'pas autorisé', 'je ne veux pas'],
      yes: ['oui', 'ouais', 'oue', 'd accord', 'daccord', 'dac', 'ok', 'okay', 'entendu', 'compris', 'bien sûr', 'carrément', 'tout à fait', 'volontiers', 'c est bon', 'cest bon', 'ça marche', 'ca marche', 'parfait'],
      no: ['non', 'nan', 'nope', 'pas encore', 'attends', 'attendez', 'minute', 'une seconde', 'pas tout de suite', 'pas maintenant', 'plus tard', 'laisse', 'laisse tomber', 'pas vraiment'],
      end: ['fin du retour', 'fin du feedback', 'terminer le retour', 'terminer la session', 'arrêter la conversation', 'on arrête là', 'on s arrête là', 'on arrete la', 'on a fini', 'c est fini', 'cest fini', 'j ai fini', 'jai fini', 'j ai terminé', 'jai terminé', 'c est tout', 'cest tout', 'c est tout pour moi', 'voilà c est tout', 'c est bon pour moi', 'fini pour moi', 'terminé pour moi'],
      list: ['montre moi la liste', 'montrez moi la liste', 'montrez la liste', 'affiche la liste', 'affichez la liste', 'afficher la liste', 'la liste d abord', 'la liste dabord', 'd abord la liste', 'voir la liste', 'liste finale', 'la liste finale', 'envoie la liste', 'envoyez la liste', 'fais voir la liste', 'je veux voir la liste', 'montre la liste', 'donne moi la liste', 'donnez moi la liste', 'la liste'],
      work: ['lance le travail', 'lancez le travail', 'lancer le travail', 'lance le travail tout de suite', 'commence le travail', 'commencez le travail', 'commencer le travail', 'commence le travail tout de suite', 'démarre le travail', 'démarrez le travail', 'démarrer le travail', 'démarre le travail tout de suite', 'fais les modifications', 'faites les modifications', 'fais les modifs', 'faites les modifs', 'applique les changements', 'appliquez les changements', 'applique les modifications', 'appliquez les modifications', 'exécute le travail', 'exécutez le travail', 'exécuter le travail'],
      against: ['pas', 'ne', 'n', 'rien', 'aucun', 'aucune', 'non', 'attends', 'attendez', 'attendre', 'tard', 'annule', 'annuler', 'annulez', 'stop', 'stoppe', 'arrête', 'arrêter', 'arrêtez', 'minute', 'seconde', 'pause', 'jamais'],
    },
  },
  de: {
    name: 'German',
    read: { and: 'und', to: ' bis ', gap: ' ', color: 'Farbcode', unit: { px: 'Pixel', rem: 'rem', em: 'em', ms: 'Millisekunden', percent: 'Prozent', dp: 'D P', pt: 'Punkt' } },
    say: {
      move: "Verschiebe Gariki in den Ordner „Programme“ und öffne es erneut. Am jetzigen Ort führt macOS es von einer temporären Stelle aus und vergisst die erteilten Berechtigungen.",
      search: (d) => `Ich möchte im Web nach „${d}“ suchen.`, fetch: (d) => `Ich möchte die Webseite ${d} öffnen.`, read: (d) => `Ich möchte ${d} lesen.`, edit: (d) => `Ich möchte ${d} ändern.`, command: () => 'Ich möchte einen Befehl ausführen.', tool: (d) => `Ich möchte ${d} verwenden.`,
      ask: 'Sag erlauben oder ablehnen.', click: 'Das ist wichtig, bitte klicke auf dem Bildschirm.', end: 'Soll ich dir erst die fertige Liste zeigen oder gleich mit der Arbeit beginnen?', which: 'Sag es bitte noch einmal: Liste zeigen oder gleich starten?', goOn: 'Okay, weiter.', later: 'Es gibt viel nachzusehen, das dauert noch etwas. Soll ich den Rest nach dem Feedback machen? Wenn ich jetzt weitersuchen soll, sag weiter.', still: 'Okay, ich suche weiter.', tidy: (a) => `${a} komprimiert die Sitzung. Das kann über eine Minute dauern. Was du gesagt hast, habe ich mir gemerkt.`,
      does: {
        remove: 'Es enthält einen Befehl, der Dateien oder Ordner löscht.', undo: 'Es enthält einen Git-Befehl, der einen gespeicherten Stand zurücksetzt oder ändert. Ungespeicherte Änderungen können verloren gehen.', send: 'Es enthält einen Befehl, der etwas hochlädt oder veröffentlicht.', stop: 'Es enthält einen Befehl, der laufende Programme schließt.', system: 'Es enthält einen Befehl, der Einstellungen oder Berechtigungen des Computers ändert.', install: 'Es lädt Programme aus dem Internet herunter und installiert sie.', net: 'Es enthält einen Befehl, der sich mit dem Internet verbindet.',
        outside: 'Es greift auf Dateien außerhalb dieses Projektordners zu.', secret: 'Es öffnet eine Datei, die Passwörter oder Schlüssel enthalten kann. Wenn du es erlaubst, bekommt die KI den Inhalt.', look: 'Es schaut sich Dateien nur an oder listet sie auf.', check: 'Es testet oder baut das Projekt.', read: 'Es liest eine Datei im Projekt.', edit: 'Es ändert eine Datei im Projekt.', tool: 'Es nutzt ein anderes Tool, das mit der KI verbunden ist. Lehne ab, wenn du nicht weißt, was es ist.', unknown: 'Wir können nicht erkennen, was dieser Befehl tut. Lehne ab, wenn du dir nicht sicher bist.',
      },
    },
    hear: {
      lead: ['ok', 'okay', 'ja', 'na', 'also', 'so', 'jetzt', 'dann', 'bitte', 'mal', 'einfach', 'hmm', 'hm', 'gut', 'super'],
      tail: ['bitte', 'jetzt', 'mal', 'sofort', 'gleich', 'gerne', 'gern', 'schon', 'erstmal', 'erst mal', 'bitte schön'],
      allow: ['erlauben', 'erlaube es', 'erlaub es', 'erlaub das', 'genehmigen', 'genehmigt', 'freigeben', 'gib frei', 'gib es frei', 'zulassen', 'lass zu', 'lass es zu', 'weiter erlauben', 'immer erlauben'],
      deny: ['ablehnen', 'lehne ab', 'lehn ab', 'abgelehnt', 'nicht erlauben', 'erlaub das nicht', 'verbieten', 'nicht zulassen', 'mach das nicht', 'nicht machen', 'lass das', 'bitte nicht', 'lieber nicht', 'bloss nicht', 'bloß nicht', 'auf keinen fall', 'auf gar keinen fall'],
      yes: ['ja', 'jo', 'jup', 'jep', 'jawohl', 'ja gern', 'ja gerne', 'klar', 'na klar', 'alles klar', 'genau', 'stimmt', 'richtig', 'passt', 'okay', 'ok', 'gerne'],
      no: ['nein', 'nee', 'ne', 'nö', 'noch nicht', 'nicht jetzt', 'warte', 'warte mal', 'moment', 'moment mal', 'einen moment', 'stopp', 'stop', 'halt mal'],
      end: ['feedback beenden', 'feedback ende', 'das wars', 'das war es', 'das war alles', 'das wäre alles', 'das wars für heute', 'das wärs für heute', 'ich bin fertig', 'bin fertig', 'wir sind fertig', 'ich bin durch', 'wir sind durch', 'soweit fertig', 'alles gesagt', 'reicht für heute', 'das reicht', 'schluss für heute', 'das wärs', 'gespräch beenden', 'sitzung beenden'],
      list: ['liste zeigen', 'liste anzeigen', 'zeig mir die liste', 'zeig die liste', 'liste bitte', 'erst die liste', 'zuerst die liste', 'erstmal die liste', 'erst mal die liste', 'die liste', 'liste', 'liste ansehen', 'liste anschauen', 'ich will die liste sehen', 'fertige liste', 'änderungsliste'],
      work: ['arbeit starten', 'arbeit direkt starten', 'starte die arbeit', 'start die arbeit', 'mit der arbeit beginnen', 'arbeit beginnen', 'fang mit der arbeit an', 'sofort starten', 'jetzt starten', 'sofort umsetzen', 'jetzt umsetzen', 'direkt umsetzen', 'änderungen umsetzen', 'alles direkt umsetzen'],
      against: ['nicht', 'nichts', 'kein', 'keine', 'keinen', 'keinem', 'keiner', 'nie', 'niemals', 'warte', 'warten', 'später', 'spaeter', 'abbrechen', 'abbruch', 'stopp', 'stop', 'moment', 'zuerst', 'vorher', 'nachher', 'erstmal', 'erst mal'],
    },
  },
  pt: {
    name: 'Portuguese (Brazil)',
    read: { and: 'e', to: ' a ', gap: ' ', color: 'código de cor', unit: { px: 'pixels', rem: 'rem', em: 'em', ms: 'milissegundos', percent: 'por cento', dp: 'D P', pt: 'pontos' } },
    say: {
      move: "Mova o Gariki para a pasta Aplicativos e abra-o de novo. Onde está agora, o macOS o executa de um local temporário e esquece as permissões que você concede.",
      search: (d) => `Quero pesquisar "${d}" na web.`, fetch: (d) => `Quero abrir a página ${d}.`, read: (d) => `Quero ler ${d}.`, edit: (d) => `Quero alterar ${d}.`, command: () => 'Quero executar um comando.', tool: (d) => `Quero usar ${d}.`,
      ask: 'Diga permitir ou negar.', click: 'Essa ação é importante, então clique na tela, por favor.', end: 'Quer ver a lista final ou já começar o trabalho?', which: 'Pode repetir? Mostrar a lista ou começar agora?', goOn: 'Certo, pode continuar.', later: 'Há muita coisa para pesquisar e vai demorar mais um pouco. Deixo o resto para depois do feedback? Para seguir agora, diga continuar.', still: 'Certo, vou continuar pesquisando.', tidy: (a) => `${a} está compactando a sessão. Pode levar mais de um minuto. Ainda lembro do que você disse.`,
      does: {
        remove: 'Contém um comando que exclui arquivos ou pastas.', undo: 'Contém um comando do Git que restaura ou altera um estado salvo. Alterações não salvas podem se perder.', send: 'Contém um comando que envia ou publica alguma coisa.', stop: 'Contém um comando que fecha programas abertos.', system: 'Contém um comando que altera configurações ou permissões do computador.', install: 'Baixa e instala programas da internet.', net: 'Contém um comando que se conecta à internet.',
        outside: 'Trabalha com arquivos fora da pasta deste projeto.', secret: 'Abre um arquivo que pode conter senhas ou chaves. Se você permitir, a IA recebe o conteúdo dele.', look: 'Apenas consulta ou lista arquivos.', check: 'Testa ou compila o projeto.', read: 'Lê um arquivo do projeto.', edit: 'Altera um arquivo do projeto.', tool: 'Usa outra ferramenta ligada à IA. Negue se você não souber o que é.', unknown: 'Não dá para saber o que este comando faz. Negue se não tiver certeza.',
      },
    },
    hear: {
      lead: ['ok', 'okay', 'tá', 'ta', 'beleza', 'sim', 'bom', 'bem', 'então', 'entao', 'agora', 'só', 'so', 'por favor', 'bora', 'vamos', 'tipo', 'ó'],
      tail: ['por favor', 'agora', 'mesmo', 'já', 'ja', 'logo', 'tá', 'ta', 'beleza', 'ai', 'aí'],
      allow: ['permitir', 'permito', 'permita', 'pode permitir', 'deixa fazer', 'autorizo', 'autorizar', 'pode autorizar', 'aprovar', 'aprovo', 'pode aprovar', 'libera', 'liberar', 'pode liberar', 'tá liberado', 'ta liberado', 'tá autorizado', 'ta autorizado', 'continuar permitindo', 'permitir sempre', 'permite', 'tá permitido', 'ta permitido'],
      deny: ['negar', 'nega', 'nego', 'não permitir', 'nao permitir', 'não permite', 'nao permite', 'recusar', 'recuso', 'não autorizo', 'nao autorizo', 'não faz', 'nao faz', 'não faça', 'nao faca', 'não libera', 'nao libera', 'não deixa', 'nao deixa', 'bloqueia', 'bloquear', 'deixa pra lá', 'deixa pra la'],
      yes: ['sim', 'claro', 'isso', 'isso mesmo', 'tá', 'ta', 'tá bom', 'ta bom', 'pode ser', 'beleza', 'certo', 'com certeza', 'positivo', 'aham', 'uhum', 'ok', 'okay'],
      no: ['não', 'nao', 'ainda não', 'ainda nao', 'espera', 'espere', 'espera aí', 'espera ai', 'pera aí', 'pera ai', 'calma', 'deixa eu ver', 'negativo', 'agora não', 'agora nao', 'segura'],
      end: ['encerrar feedback', 'encerrar o feedback', 'terminar feedback', 'terminar o feedback', 'finalizar feedback', 'finalizar o feedback', 'encerrar conversa', 'encerrar a conversa', 'terminar conversa', 'terminar a conversa', 'finalizar conversa', 'finalizar a conversa', 'encerrar sessão', 'encerrar sessao', 'finalizar sessão', 'finalizar sessao', 'pode encerrar', 'pode finalizar', 'é só isso', 'e so isso', 'só isso', 'so isso', 'era só isso', 'era so isso', 'por hoje é só', 'por hoje e so', 'chega por hoje', 'acabei', 'terminei', 'chega por aqui'],
      list: ['mostrar a lista', 'mostra a lista', 'mostra a lista final', 'mostrar lista', 'ver a lista', 'ver a lista final', 'ver lista', 'só a lista', 'so a lista', 'a lista primeiro', 'lista primeiro', 'lista antes', 'lista final', 'me mostra a lista', 'manda a lista', 'quero ver a lista', 'abre a lista', 'abrir a lista', 'exibir a lista'],
      work: ['começar o trabalho', 'comecar o trabalho', 'começa o trabalho', 'comeca o trabalho', 'iniciar o trabalho', 'iniciar trabalho', 'inicia o trabalho', 'pode iniciar o trabalho', 'pode começar o trabalho', 'pode comecar o trabalho', 'começar a trabalhar', 'comecar a trabalhar', 'começar agora', 'comecar agora', 'começa agora', 'comeca agora', 'pode começar agora', 'pode comecar agora', 'já começar', 'ja comecar', 'já começa', 'ja comeca', 'já pode começar', 'ja pode comecar', 'começar logo', 'comecar logo', 'começa logo', 'comeca logo'],
      against: ['não', 'nao', 'nem', 'nunca', 'nada', 'nenhum', 'nenhuma', 'jamais', 'espera', 'espere', 'aguarda', 'aguarde', 'depois', 'antes', 'primeiro', 'cancela', 'cancelar', 'pare', 'parar', 'calma', 'ainda', 'segura', 'pera', 'peraí', 'perai'],
    },
  },
};

module.exports = { words };
