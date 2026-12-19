// Карта академии: названия тем и заданий. Это не секрет и лежит в коде.
// Тексты уроков здесь НЕ хранятся: репозиторий публичный, они живут только в базе D1 (таблица lessons).
// Код урока (id) виден админу на карте: по нему урок создаётся в админке.
const T = (ru, uz, en) => ({ ru, uz, en });
const L = (ru, uz, en, task) => ({ title: T(ru, uz, en), task });
const same = (s) => L(s, s, s);
const at = (id, x) => ({ ...x, id });
const numbered = (prefix, list) => list.map((x, i) => at(`${prefix}-${i + 1}`, x));
const prefixed = (prefix, name, list) => numbered(prefix, list.map((x) => ({ ...x, title: T(`${name}: ${x.title.ru}`, `${name}: ${x.title.uz}`, `${name}: ${x.title.en}`) })));

const linux = prefixed("b1-linux", "Linux", [
  L("введение", "tanişuv", "introduction"),
  L("дистрибутивы и экосистема", "distributivlar va ekotizim", "distributions and ecosystem"),
  L("файловая система", "fayl tizimi", "file system hierarchy"),
  L("shell и терминал", "shell va terminal", "shell and terminal"),
  L("навигация", "navigatsiya", "navigation"),
  L("файлы и каталоги", "fayllar va kataloglar", "files and directories"),
  L("пользователи и группы", "foydalanuvçilar va guruhlar", "users and groups"),
  L("права доступа", "kiriş huquqlari", "permissions"),
  L("процессы и службы", "jarayonlar va xizmatlar", "processes and services"),
  L("сеть", "tarmoq", "networking"),
  L("логи и мониторинг", "loglar va monitoring", "logging and monitoring"),
  L("управление пакетами", "paketlarni boşqariş", "package management"),
  L("скрипты Bash", "Bash skriptlari", "Bash scripting"),
  L("защита", "himoya", "security"),
]);

const windows = prefixed("b1-win", "Windows", [
  L("введение", "kiriş", "introduction"), L("установка и настройка", "örnatiş va sozlaş", "installation"),
  L("файловая система", "fayl tizimi", "file system"), same("CMD"), same("PowerShell"),
  L("пользователи и группы", "foydalanuvçilar va guruhlar", "users and groups"), L("права NTFS", "NTFS huquqlari", "NTFS permissions"),
  L("процессы и службы", "jarayonlar va xizmatlar", "processes and services"), L("сеть", "tarmoq", "networking"),
  same("Event Viewer"), L("средства защиты", "himoya vositalari", "security features"), L("реестр", "reestr", "registry"),
  L("программы и пакеты", "dasturlar va paketlar", "software and packages"), L("скрипты PowerShell", "PowerShell skriptlari", "PowerShell scripting"),
  same("hardening"), L("расследование", "tergov", "investigation"),
]);

const tactics = [
  L("Разведка", "Razvedka", "Reconnaissance"), L("Подготовка ресурсов", "Resurslarni tayyorlaş", "Resource development"),
  L("Первичный доступ", "Dastlabki kiriş", "Initial access"), L("Выполнение кода", "Kod bajariş", "Execution"),
  L("Закрепление", "Mustahkamlaniş", "Persistence"), L("Повышение привилегий", "Huquqlarni oşiriş", "Privilege escalation"),
  L("Скрытность", "Yaşiriniş", "Stealth"), L("Отключение защиты", "Himoyani öçiriş", "Defense impairment"),
  L("Кража учётных данных", "Hisob ma'lumotlarini öğirlaş", "Credential access"), L("Изучение сети", "Tarmoqni örganiş", "Discovery"),
  L("Перемещение по сети", "Tarmoq böylab siljiş", "Lateral movement"), L("Сбор данных", "Ma'lumot yiğiş", "Collection"),
  L("Управление (C2)", "Boşqaruv (C2)", "Command and control"), L("Вывод данных", "Ma'lumotni çiqarib ketiş", "Exfiltration"),
  L("Ущерб", "Zarar yetkaziş", "Impact"),
];

export const TRACKS = [
  { id: "blue", name: "Blue team", about: T("Защита: найти атаку и отреагировать", "Himoya: hujumni topiş va javob qaytariş", "Defence: detect attacks and respond"), levels: [
    { title: T("Фундамент", "Poydevor", "Foundations"), lessons: [
      at("b1-intro", L("Что такое Blue team и SOC", "Blue team va SOC nima", "What Blue team and SOC are")),
      ...linux, ...windows,
      at("network", L("Сеть: IP, порты, DNS", "Tarmoq: IP, portlar, DNS", "Networking: IP, ports, DNS")),
      at("logs", L("Логи: что в них искать", "Loglar: nimani qidiriş", "Logs: what to look for")),
      at("b1-tcpdump", same("tcpdump")),
      at("b1-regex", L("Регулярные выражения", "Regulyar ifodalar", "Regular expressions")),
    ] },
    { title: T("Инструменты SOC", "SOC vositalari", "SOC tools"), lessons: numbered("b2", [
      L("Event ID в Windows", "Windowsda Event ID", "Windows Event IDs"), L("Логи входа в Linux", "Linuxda kiriş loglari", "Linux auth logs"),
      L("Восстановление хронологии", "Xronologiyani tiklaş", "Timeline analysis"), L("Сетевые индикаторы", "Tarmoq indikatorlari", "Network indicators"),
      L("Установка Wazuh", "Wazuh örnatiş", "Installing Wazuh"), L("Настройка Sysmon", "Sysmon sozlaş", "Configuring Sysmon"),
      L("Правила Wazuh", "Wazuh qoidalari", "Wazuh rules"), L("Правила Sigma", "Sigma qoidalari", "Sigma rules"),
      L("Запросы KQL и Splunk", "KQL va Splunk sörovlari", "KQL and Splunk queries"), L("Лаборатория Active Directory", "Active Directory laboratoriyasi", "Active Directory lab"),
    ]) },
    { title: T("Расследования", "Tergovlar", "Investigations"), lessons: [
      at("phishing", L("Фишинг: разбор письма", "Fişing: xatni tahlil qiliş", "Phishing: analysing an email")),
      ...numbered("b3", [
        L("Подбор пароля", "Parolni saralaş", "Brute force"), L("Подозрительный PowerShell", "Şubhali PowerShell", "Suspicious PowerShell"),
        L("Новый администратор", "Yangi administrator", "New admin account"), L("Отключение Defender", "Defender öçirilişi", "Defender disabled"),
        L("Сканирование Nmap", "Nmap skaneri", "Nmap scan"), L("Очистка логов", "Loglarni tozalaş", "Log clearing"),
        L("Задача в планировщике", "Rejalaştiruvçidagi vazifa", "Scheduled task"), L("Вредоносный файл", "Zararli fayl", "Malicious file"),
        L("Лаборатория: Nmap", "Laboratoriya: Nmap", "Lab: Nmap"), L("Лаборатория: PowerShell", "Laboratoriya: PowerShell", "Lab: PowerShell"),
        L("Лаборатория: LOLBins", "Laboratoriya: LOLBins", "Lab: LOLBins"), L("Лаборатория: фишинг", "Laboratoriya: fişing", "Lab: phishing"),
        L("Лаборатория: ransomware", "Laboratoriya: ransomware", "Lab: ransomware"),
        L("Лаборатория: закрепление в Windows", "Laboratoriya: Windowsda mustahkamlaniş", "Lab: Windows persistence"),
      ]),
    ] },
    { title: T("Реагирование по MITRE ATT&CK", "MITRE ATT&CK böyiça javob", "Response by MITRE ATT&CK"), lessons: numbered("b4", [
      ...tactics, L("Атаки на облака", "Bulutga hujumlar", "Cloud attacks"), L("Триаж тревог", "Signallarni saralaş", "Alert triage"),
      L("Реагирование на инцидент", "Intsidentga javob", "Incident response"),
    ]) },
    { title: T("Threat hunting", "Threat hunting", "Threat hunting"), lessons: numbered("b5", tactics.map((x) => ({
      title: T(`Гипотеза: ${x.title.ru.toLowerCase()}`, `Gipoteza: ${x.title.uz.toLowerCase()}`, `Hypothesis: ${x.title.en.toLowerCase()}`),
    }))) },
  ] },
  { id: "red", name: "Red team", about: T("Атака: только в своей лаборатории", "Hujum: faqat öz laboratoriyangizda", "Offence: in your own lab only"), levels: [
    { title: T("Правила и лаборатория", "Qoidalar va laboratoriya", "Rules and lab"), lessons: numbered("r0", [
      L("Закон и разрешение", "Qonun va ruxsat", "Law and permission", T("Напиши своими словами, что можно проверять и какое разрешение нужно.", "Nimani tekşiriş mumkinligi va qanday ruxsat kerakligini öz sözingiz bilan yozing.", "Write in your own words what you may test and which permission you need.")),
      L("Своя лаборатория", "Öz laboratoriyangiz", "Your own lab", T("Подними виртуальную машину без доступа в чужие сети и сделай снимок.", "Begona tarmoqlarga çiqmaydigan virtual maşina yarating va snapshot oling.", "Set up a VM with no access to other networks and take a snapshot.")),
      L("Kali и терминал", "Kali va terminal", "Kali and the terminal", T("Установи Kali в виртуальной машине и обнови пакеты.", "Kali ni virtual maşinaga örnating va paketlarni yangilang.", "Install Kali in a VM and update the packages.")),
      L("Juice Shop: установка", "Juice Shop: örnatiş", "Juice Shop: setup", T("Запусти Juice Shop у себя и найди страницу Score Board.", "Juice Shop ni özingizda işga tuşiring va Score Board sahifasini toping.", "Run Juice Shop locally and find the Score Board.")),
    ]) },
    { title: T("Разведка", "Razvedka", "Reconnaissance"), lessons: numbered("r1", [
      L("DNS своего стенда", "Öz stendingiz DNS i", "DNS of your lab", T("Выпиши записи A, MX и TXT своего тестового домена.", "Test domeningizning A, MX va TXT yozuvlarini yozib çiqing.", "List the A, MX and TXT records of your test domain.")),
      L("Nmap: порты и службы", "Nmap: portlar va xizmatlar", "Nmap: ports and services", T("Просканируй свою виртуальную машину и объясни каждый открытый порт.", "Öz virtual maşinangizni skaner qiling va har bir oçiq portni tuşuntiring.", "Scan your own VM and explain every open port.")),
      L("Страницы и каталоги", "Sahifalar va kataloglar", "Pages and directories", T("Найди в своём Juice Shop адреса, которых нет в меню.", "Öz Juice Shop ingizda menyuda yöq manzillarni toping.", "Find addresses in your Juice Shop that are not in the menu.")),
    ]) },
    { title: T("Веб на OWASP Juice Shop", "OWASP Juice Shop da veb", "Web on OWASP Juice Shop"), lessons: numbered("r2", [
      ["Injection", "Login Admin"], ["Broken Access Control", "View Basket"], ["Broken Authentication", "Password Strength"],
      ["XSS", "DOM XSS"], ["Sensitive Data Exposure", "Confidential Document"], ["Improper Input Validation", "Zero Stars"],
      ["Security Misconfiguration", "Error Handling"], ["Vulnerable Components", "Vulnerable Library"], ["Cryptographic Issues", "Weird Crypto"],
    ].map(([name, task]) => L(name, name, name, T(
      `Реши задачу «${task}» и запиши, как это исправить.`,
      `«${task}» topşirigini bajaring va uni qanday tuzatişni yozing.`,
      `Solve the “${task}” challenge and note how to fix it.`)))) },
    { title: T("Техники ATT&CK на Atomic Red Team", "Atomic Red Team bilan ATT&CK texnikalari", "ATT&CK techniques with Atomic Red Team"), lessons: numbered("r3", [
      ["T1059.001", "PowerShell"], ["T1053.005", "Scheduled Task"], ["T1548.002", "Bypass UAC"], ["T1552.001", "Credentials In Files"],
      ["T1082", "System Information Discovery"], ["T1021.001", "Remote Desktop Protocol"], ["T1560.001", "Archive via Utility"], ["T1070.001", "Clear Windows Event Logs"],
    ].map(([code, name]) => L(`${code} ${name}`, `${code} ${name}`, `${code} ${name}`, T(
      `В своей виртуальной машине выполни один тест ${code}, найди его следы в логах и верни снимок.`,
      `Öz virtual maşinangizda bitta ${code} testini bajaring, loglardan izini toping va snapshotni tiklang.`,
      `Run one ${code} test in your own VM, find its traces in the logs, then restore the snapshot.`)))) },
    { title: T("Отчёт", "Hisobot", "Report"), lessons: numbered("r4", [
      L("Как писать отчёт", "Hisobot yoziş", "Writing a report", T("Опиши одну находку: что это, как повторить, чем опасно, как исправить.", "Bitta topilmani yozing: bu nima, qanday takrorlanadi, xavfi, qanday tuzatiladi.", "Describe one finding: what it is, how to reproduce, the risk, the fix.")),
      L("Итоговое задание", "Yakuniy topşiriq", "Final assignment", T("Реши три любые задачи Juice Shop и оформи общий отчёт.", "Juice Shop ning istalgan 3 ta topşirigini bajarib, umumiy hisobot tayyorlang.", "Solve any three Juice Shop challenges and write one report.")),
    ]) },
  ] },
  { id: "dfir", name: "DFIR", about: T("Расследование инцидентов: собрать следы и восстановить события", "Intsidentlarni tergov qiliş: izlarni yiğiş va voqealarni tiklaş", "Incident investigation: collect evidence and reconstruct events"), levels: [
    { title: T("Основы форензики", "Forenzika asoslari", "Forensics basics"), lessons: numbered("f1", [
      L("Что такое DFIR", "DFIR nima", "What DFIR is"), L("Порядок реагирования", "Javob qaytariş tartibi", "The response process"),
      L("Сохранение улик", "Dalillarni saqlaş", "Preserving evidence"), L("Хеши и целостность", "Xeşlar va yaxlitlik", "Hashes and integrity"),
    ]) },
    { title: T("Сбор данных", "Ma'lumot yiğiş", "Acquisition"), lessons: numbered("f2", [
      L("Образ диска", "Disk obrazi", "Disk imaging"), L("Дамп памяти", "Xotira dampi", "Memory dump"), L("Сбор логов", "Loglarni yiğiş", "Collecting logs"),
    ]) },
    { title: T("Анализ", "Tahlil", "Analysis"), lessons: numbered("f3", [
      L("Артефакты Windows", "Windows artefaktlari", "Windows artifacts"), L("Артефакты Linux", "Linux artefaktlari", "Linux artifacts"),
      L("Анализ памяти", "Xotira tahlili", "Memory analysis"), L("Следы в браузере", "Brauzerdagi izlar", "Browser traces"),
      L("Сетевой трафик", "Tarmoq trafigi", "Network traffic"), L("Отчёт о расследовании", "Tergov hisoboti", "Investigation report"),
    ]) },
  ] },
  { id: "web", name: "Web security", about: T("Безопасность сайтов: как находят уязвимости и как их закрывают", "Saytlar xavfsizligi: zaifliklar qanday topiladi va yopiladi", "Website security: how flaws are found and fixed"), levels: [
    { title: T("Как работает веб", "Veb qanday işlaydi", "How the web works"), lessons: numbered("w1", [
      L("HTTP: запрос и ответ", "HTTP: sörov va javob", "HTTP requests and responses"), L("Cookie и сессии", "Cookie va sessiyalar", "Cookies and sessions"),
      L("Инструменты разработчика в браузере", "Brauzerdagi dasturçi vositalari", "Browser developer tools"), L("Burp Suite: начало", "Burp Suite: boşlaniş", "Burp Suite basics"),
    ]) },
    { title: T("Уязвимости и защита", "Zaifliklar va himoya", "Flaws and fixes"), lessons: numbered("w2", [
      L("SQL-инъекции", "SQL inyeksiyalar", "SQL injection"), L("XSS", "XSS", "XSS"), L("CSRF", "CSRF", "CSRF"),
      L("Контроль доступа", "Kiriş nazorati", "Access control"), L("Вход и пароли", "Kiriş va parollar", "Authentication and passwords"),
      L("SSRF", "SSRF", "SSRF"), L("Загрузка файлов", "Fayl yuklaş", "File uploads"),
    ]) },
    { title: T("Настройка сайта", "Saytni sozlaş", "Hardening"), lessons: numbered("w3", [
      L("Заголовки безопасности и CSP", "Xavfsizlik sarlavhalari va CSP", "Security headers and CSP"), L("HTTPS и TLS", "HTTPS va TLS", "HTTPS and TLS"),
      L("Уязвимые зависимости", "Zaif bog'liqliklar", "Vulnerable dependencies"),
    ]) },
  ] },
];

export const SOURCES = [
  ["Blue-Team-Handbook", "https://github.com/Kashif-Mashi/Blue-Team-Handbook", "Kashif Mashi"],
  ["security-playbooks", "https://github.com/secwexen/security-playbooks", "secwexen"],
  ["soc-detection-lab", "https://github.com/HarryKlrr/soc-detection-lab", "Harry"],
  ["blue-team-detection-lab", "https://github.com/ag48665/blue-team-detection-lab", "Agata Gabara"],
  ["atomic-red-team", "https://github.com/redcanaryco/atomic-red-team", "Red Canary"],
  ["juice-shop", "https://github.com/juice-shop/juice-shop", "Bjoern Kimminich & OWASP"],
];

export const LESSONS = TRACKS.flatMap((t) => t.levels.flatMap((l) => l.lessons));
export const LESSON_IDS = new Set(LESSONS.map((x) => x.id));
