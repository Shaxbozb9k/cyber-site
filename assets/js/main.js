// Общий скрипт сайта: переключатель языка RU/UZ, мобильное меню, фильтр блога.
// Каждый элемент с data-i18n="ключ" получает текст из словаря ниже.
// Русский — язык по умолчанию (он же записан прямо в HTML).
// Другие скрипты берут переводы через window.CZ.t(ключ, {подстановки}).

const I18N = {
  ru: {
    "skip": "Перейти к содержимому",
    "menu": "меню",
    "nav.home": "главная",
    "nav.blog": "блог",
    "nav.tools": "инструменты",
    "nav.news": "советы",
    "nav.portfolio": "портфолио",
    "footer.note": "Тестирую только с разрешения.",

    "home.title": "Безопасность без лишней магии",
    "home.lead": "Учебные материалы, разборы задач и практические инструменты по кибербезопасности — на русском и узбекском.",
    "home.cta.tools": "Открыть инструменты",
    "home.cta.blog": "Читать блог",
    "home.areas": "Что здесь есть",
    "home.a1.t": "Блог и разборы",
    "home.a1.d": "Статьи об уязвимостях и разборы задач TryHackMe и Hack The Box — шаг за шагом.",
    "home.a2.t": "Инструменты",
    "home.a2.d": "Проверка пароля, генератор паролей, расчёт хеша и проверка ссылки на фишинг — прямо в браузере.",
    "home.a3.t": "Советы",
    "home.a3.d": "Короткие правила безопасности для обычных пользователей: пароли, почта, телефон.",
    "home.go": "перейти",
    "home.latest": "Последние материалы",

    "tag.article": "статья",
    "tag.writeup": "разбор",
    "blog.title": "Блог и разборы",
    "blog.lead": "Статьи об уязвимостях и разборы задач с TryHackMe и Hack The Box.",
    "blog.f.all": "все",
    "blog.f.article": "статьи",
    "blog.f.writeup": "разборы",
    "back.blog": "← все статьи",
    "article.ruonly": "Статья пока только на русском.",

    "tools.title": "Инструменты",
    "tools.lead": "Мини-приложения на JavaScript. Всё считается в твоём браузере — данные никуда не отправляются.",

    "t1.title": "Проверка пароля",
    "t1.note": "Введи пароль, чтобы оценить его стойкость. Лучше проверять похожий, а не настоящий.",
    "t1.label": "Пароль",
    "t1.show": "показать пароль",
    "p.level0": "очень слабый",
    "p.level1": "слабый",
    "p.level2": "средний",
    "p.level3": "хороший",
    "p.level4": "сильный",
    "p.result": "Стойкость: {level}, около {bits} бит",
    "p.tip.short": "Сделай пароль длиннее: хотя бы 14 символов.",
    "p.tip.mix": "Добавь строчные и заглавные буквы, цифры или символы.",
    "p.tip.common": "Это один из самых популярных паролей: его подберут сразу.",
    "p.tip.repeat": "Слишком много повторяющихся символов.",
    "p.tip.seq": "Есть простая последовательность (abc, 123, qwerty).",
    "p.tip.pattern": "Слово с цифрами в конце — шаблон, который подбирают в первую очередь.",
    "p.tip.phrase": "Попробуй парольную фразу из 5–6 случайных слов.",
    "p.tip.ok": "Хороший пароль. Не используй его на нескольких сайтах.",

    "t2.title": "Генератор паролей",
    "t2.note": "Случайные пароли из защищённого генератора браузера.",
    "t2.len": "Длина",
    "t2.lower": "строчные",
    "t2.upper": "заглавные",
    "t2.digits": "цифры",
    "t2.symbols": "символы",
    "t2.copy": "Копировать",
    "t2.gen": "Сгенерировать",
    "g.copied": "Скопировано",
    "g.copyfail": "Не удалось скопировать. Выдели пароль и скопируй вручную.",
    "g.nochar": "Выбери хотя бы один тип символов.",

    "t3.title": "Хеш: SHA-256 и MD5",
    "t3.note": "Хеш считается из текста, который ты введёшь. MD5 ненадёжен для защиты, используй его только для сверки файлов.",
    "t3.label": "Текст",
    "h.nosub": "SHA-256 доступен только на https или localhost.",

    "t4.title": "Проверка ссылки на фишинг",
    "t4.note": "Ссылка не открывается и никуда не отправляется: анализируется только её адрес.",
    "t4.label": "Ссылка",
    "t4.btn": "Проверить",
    "t4.disclaimer": "Это грубая оценка по признакам адреса, а не гарантия. Если сомневаешься, не открывай ссылку.",
    "ph.empty": "Введи ссылку.",
    "ph.invalid": "Не похоже на ссылку.",
    "ph.ok": "Явных признаков фишинга в адресе не найдено.",
    "ph.warn": "Есть подозрительные признаки.",
    "ph.bad": "Высокий риск: не открывай эту ссылку.",
    "ph.r.http": "Нет шифрования: адрес начинается с http, а не https.",
    "ph.r.ip": "Вместо имени сайта указан IP-адрес.",
    "ph.r.at": "В адресе есть «@»: всё до него браузер игнорирует, реальный сайт указан после.",
    "ph.r.puny": "В домене есть xn-- (похожие буквы других алфавитов): так подделывают известные сайты.",
    "ph.r.subs": "Слишком много поддоменов.",
    "ph.r.hyph": "В домене много дефисов.",
    "ph.r.long": "Очень длинный адрес.",
    "ph.r.short": "Сокращённая ссылка: настоящий адрес скрыт.",
    "ph.r.tld": "Зона домена часто используется для рассылок и обмана.",
    "ph.r.brand": "Похоже на имитацию «{brand}»: настоящий сайт на другом домене.",
    "ph.r.port": "Нестандартный порт.",
    "ph.r.pct": "Много закодированных символов (%xx): так прячут настоящий адрес.",
    "ph.r.kw": "В адресе слова вроде login, verify, secure: так часто выглядят поддельные страницы входа.",

    "news.title": "Новости и советы",
    "news.lead": "Простые правила безопасности для тех, кто не работает в IT.",
    "news.later": "Новостная лента появится позже: здесь будут разборы свежих утечек и уязвимостей.",
    "n1.t": "Менеджер паролей",
    "n1.d": "Он создаёт и хранит уникальные длинные пароли. Запомнить нужно только один главный.",
    "n2.t": "Двухфакторная защита",
    "n2.d": "Включи её в почте, банке и мессенджерах. Лучше приложение-аутентификатор, чем СМС.",
    "n3.t": "Обновления",
    "n3.d": "Обновляй систему и приложения: большинство взломов используют уже известные дыры.",
    "n4.t": "Никому не называй коды",
    "n4.d": "Код из СМС нужен только тебе. Банк и поддержка его не спрашивают.",
    "n5.t": "Резервные копии",
    "n5.d": "Храни копию важных файлов отдельно от компьютера. Это спасает от вирусов-шифровальщиков.",
    "n6.t": "Публичный Wi-Fi",
    "n6.d": "В кафе и аэропортах не заходи в банк и почту без необходимости. Включи VPN или используй мобильный интернет.",

    "pf.title": "Портфолио и контакты",
    "pf.lead": "Кто делает этот сайт, над чем работает и как связаться.",
    "pf.about": "Обо мне",
    "pf.skills": "Навыки",
    "pf.projects": "Проекты",
    "pf.contact": "Связаться со мной",
    "cf.name": "Имя",
    "cf.email": "Почта для ответа",
    "cf.msg": "Сообщение",
    "cf.send": "Отправить",
    "cf.note": "Сообщение сохраняется на сайте, владелец прочитает его в админ-панели.",
    "cf.bad.name": "Укажи имя (до 80 символов).",
    "cf.bad.email": "Проверь адрес почты.",
    "cf.bad.msg": "Напиши сообщение (от 10 до 2000 символов).",
    "cf.fast": "Слишком быстро. Подожди пару секунд и нажми ещё раз.",
    "cf.noto": "Адрес получателя ещё не настроен владельцем сайта.",
    "cf.ok": "Сообщение отправлено. Спасибо!",
    "cf.rate": "Слишком много сообщений. Попробуй позже.",
    "cf.err": "Не удалось отправить. Попробуй ещё раз.",

    "auth.login": "Войти",
    "auth.signup": "Регистрация",
    "auth.account": "Аккаунт",
    "auth.logout": "Выйти",
    "au.login.title": "Вход",
    "au.login.lead": "Войди в свой аккаунт.",
    "au.signup.title": "Регистрация",
    "au.signup.lead": "Мы отправим на почту ссылку для подтверждения.",
    "au.verify.title": "Подтверждение почты",
    "au.verify.lead": "Одну секунду.",
    "au.account.title": "Аккаунт",
    "au.account.lead": "Твой профиль на сайте.",
    "au.email": "Почта",
    "au.password": "Пароль",
    "au.pw.hint": "Не короче 12 символов. Лучше парольная фраза из нескольких слов.",
    "au.btn.login": "Войти",
    "au.btn.signup": "Создать аккаунт",
    "au.noacc": "Нет аккаунта?",
    "au.has": "Уже есть аккаунт?",
    "au.resend": "Отправить письмо ещё раз",
    "au.s.sent": "Мы отправили письмо на {email}. Откройте ссылку в нём, чтобы подтвердить почту. Ссылка действует 24 часа.",
    "au.s.resent": "Если такой аккаунт ждёт подтверждения, письмо отправлено повторно.",
    "au.s.wait": "Подождите…",
    "au.e.invalid": "Неверная почта или пароль.",
    "au.e.unverified": "Почта не подтверждена. Откройте ссылку из письма или отправьте письмо ещё раз.",
    "au.e.rate": "Слишком много попыток. Подождите и попробуйте позже.",
    "au.e.bad_email": "Проверьте адрес почты.",
    "au.e.pw_short": "Пароль короче 12 символов.",
    "au.e.pw_long": "Пароль длиннее 128 символов.",
    "au.e.pw_email": "Пароль не должен совпадать с почтой.",
    "au.e.mail_unavailable": "Отправка писем сейчас недоступна, регистрация временно закрыта.",
    "au.e.net": "Нет связи с сервером входа. Вход работает только на запущенном сайте, а не на открытом файле.",
    "au.e.generic": "Что-то пошло не так. Попробуйте ещё раз.",
    "au.forgot.link": "Забыли пароль?",
    "au.forgot.title": "Восстановление пароля",
    "au.forgot.lead": "Пришлём на почту ссылку, по которой можно задать новый пароль.",
    "au.forgot.btn": "Прислать ссылку",
    "au.forgot.sent": "Если такой аккаунт есть и почта подтверждена, мы отправили письмо со ссылкой. Она действует 1 час.",
    "au.reset.title": "Новый пароль",
    "au.reset.lead": "Придумай новый пароль для аккаунта.",
    "au.reset.new": "Новый пароль",
    "au.reset.btn": "Сохранить пароль",
    "au.reset.ok": "Пароль изменён, все прежние входы закрыты. Теперь можно войти.",
    "au.reset.bad": "Ссылка недействительна или устарела. Запроси новую на странице входа.",
    "au.chg.title": "Сменить пароль",
    "au.chg.cur": "Текущий пароль",
    "au.chg.note": "После смены все остальные входы закроются, а на почту придёт уведомление.",
    "au.chg.btn": "Сменить пароль",
    "au.chg.ok": "Пароль изменён. Остальные входы закрыты, на почту отправлено уведомление.",
    "au.e.invalid_current": "Текущий пароль неверный.",
    "au.e.pw_same": "Новый пароль совпадает с текущим.",
    "au.e.invalid_token": "Ссылка недействительна или устарела. Запроси новую на странице входа.",
    "au.v.wait": "Проверяем ссылку…",
    "au.v.ok": "Почта подтверждена. Теперь можно войти.",
    "au.v.bad": "Ссылка недействительна или устарела. Запросите письмо заново на странице входа.",
    "au.v.go": "Перейти ко входу",
    "au.a.as": "Вы вошли как",
    "au.a.admin": "Роль: администратор.",
    "au.a.user": "Роль: посетитель.",

    "au.mfa.title": "Двухфакторная защита",
    "au.mfa.lead": "Для администратора пароля мало: нужен ещё код из приложения.",
    "au.mfa.intro": "Установи приложение-аутентификатор (Google Authenticator, Aegis, Authy, 2FAS и подобные) и добавь в него этот сайт.",
    "au.mfa.start": "Начать настройку",
    "au.mfa.secret": "Ключ для приложения (добавь вручную, тип «по времени»):",
    "au.mfa.open": "Открыть в приложении",
    "au.mfa.code": "Код из приложения (6 цифр)",
    "au.mfa.enable": "Включить защиту",
    "au.mfa.codes.title": "Резервные коды",
    "au.mfa.codes.warn": "Сохрани эти 8 кодов в надёжном месте (менеджер паролей или бумага). Каждый подходит один раз и заменяет код из приложения, если потеряешь телефон. Больше они показаны не будут.",
    "au.mfa.done": "Продолжить",
    "au.mfa.verify.intro": "Введи 6-значный код из приложения или резервный код.",
    "au.mfa.verify.code": "Код",
    "au.mfa.verify.btn": "Подтвердить",
    "au.e.mfa.invalid": "Неверный код или он уже использован. Подожди следующий код из приложения.",
    "au.e.mfa.mfa_unavailable": "Двухфакторная защита не настроена на сервере (нет секрета TOTP_KEY).",
    "au.e.mfa.already_enabled": "Защита уже включена.",
    "au.e.mfa.no_setup": "Сначала начни настройку.",
    "au.a.mfa.ok": "Двухфакторная защита включена, второй шаг пройден.",
    "au.a.mfa.need": "Для доступа к админ-панели нужен второй шаг.",
    "au.a.mfa.enroll": "Двухфакторная защита ещё не настроена.",
    "au.a.mfa.go": "Пройти второй шаг",

    "e404.lead": "Такой страницы нет. Возможно, ссылка устарела.",
    "e404.home": "На главную",
    "au.admin.title": "Админ-панель",
    "au.admin.lead": "Контент, сообщения, пользователи и журнал.",
  },

  uz: {
    "skip": "Asosiy qismga o‘tish",
    "menu": "menyu",
    "nav.home": "bosh sahifa",
    "nav.blog": "blog",
    "nav.tools": "vositalar",
    "nav.news": "maslahatlar",
    "nav.portfolio": "portfolio",
    "footer.note": "Faqat ruxsat bilan sinovdan o‘tkazaman.",

    "home.title": "Ortiqcha sehrsiz xavfsizlik",
    "home.lead": "Kiberxavfsizlik bo‘yicha o‘quv materiallari, masalalar tahlili va amaliy vositalar — rus va o‘zbek tillarida.",
    "home.cta.tools": "Vositalarni ochish",
    "home.cta.blog": "Blogni o‘qish",
    "home.areas": "Bu yerda nimalar bor",
    "home.a1.t": "Blog va tahlillar",
    "home.a1.d": "Zaifliklar haqida maqolalar va TryHackMe hamda Hack The Box masalalarining bosqichma-bosqich tahlili.",
    "home.a2.t": "Vositalar",
    "home.a2.d": "Parol mustahkamligini tekshirish, parol generatori, xesh hisoblash va havolani fishingga tekshirish — to‘g‘ridan-to‘g‘ri brauzerda.",
    "home.a3.t": "Maslahatlar",
    "home.a3.d": "Oddiy foydalanuvchilar uchun qisqa xavfsizlik qoidalari: parollar, pochta, telefon.",
    "home.go": "o‘tish",
    "home.latest": "So‘nggi materiallar",

    "tag.article": "maqola",
    "tag.writeup": "tahlil",
    "blog.title": "Blog va tahlillar",
    "blog.lead": "Zaifliklar haqida maqolalar va TryHackMe hamda Hack The Box masalalarining tahlili.",
    "blog.f.all": "hammasi",
    "blog.f.article": "maqolalar",
    "blog.f.writeup": "tahlillar",
    "back.blog": "← barcha maqolalar",
    "article.ruonly": "Maqola hozircha faqat rus tilida. O‘zbekcha tarjima keyinroq qo‘shiladi.",

    "tools.title": "Vositalar",
    "tools.lead": "JavaScript’dagi mini-ilovalar. Hammasi brauzeringizda hisoblanadi — ma’lumotlar hech qayerga yuborilmaydi.",

    "t1.title": "Parolni tekshirish",
    "t1.note": "Parol mustahkamligini baholash uchun kiriting. Haqiqiy parolni emas, unga o‘xshashini tekshirgan ma’qul.",
    "t1.label": "Parol",
    "t1.show": "parolni ko‘rsatish",
    "p.level0": "juda zaif",
    "p.level1": "zaif",
    "p.level2": "o‘rtacha",
    "p.level3": "yaxshi",
    "p.level4": "kuchli",
    "p.result": "Mustahkamlik: {level}, taxminan {bits} bit",
    "p.tip.short": "Parolni uzunroq qiling: kamida 14 belgi.",
    "p.tip.mix": "Kichik va bosh harflar, raqam yoki belgilar qo‘shing.",
    "p.tip.common": "Bu eng mashhur parollardan biri: uni darhol topishadi.",
    "p.tip.repeat": "Takrorlanuvchi belgilar juda ko‘p.",
    "p.tip.seq": "Oddiy ketma-ketlik bor (abc, 123, qwerty).",
    "p.tip.pattern": "Oxirida raqamlar bo‘lgan so‘z — avval sinab ko‘riladigan shablon.",
    "p.tip.phrase": "5–6 ta tasodifiy so‘zdan iborat parol iborasini sinab ko‘ring.",
    "p.tip.ok": "Yaxshi parol. Uni bir nechta saytda ishlatmang.",

    "t2.title": "Parol generatori",
    "t2.note": "Brauzerning himoyalangan generatoridan olingan tasodifiy parollar.",
    "t2.len": "Uzunlik",
    "t2.lower": "kichik harflar",
    "t2.upper": "bosh harflar",
    "t2.digits": "raqamlar",
    "t2.symbols": "belgilar",
    "t2.copy": "Nusxalash",
    "t2.gen": "Yaratish",
    "g.copied": "Nusxalandi",
    "g.copyfail": "Nusxalab bo‘lmadi. Parolni belgilab, qo‘lda nusxalang.",
    "g.nochar": "Kamida bitta belgi turini tanlang.",

    "t3.title": "Xesh: SHA-256 va MD5",
    "t3.note": "Xesh siz kiritgan matndan hisoblanadi. MD5 himoya uchun ishonchsiz, uni faqat fayllarni solishtirish uchun ishlating.",
    "t3.label": "Matn",
    "h.nosub": "SHA-256 faqat https yoki localhost’da ishlaydi.",

    "t4.title": "Havolani fishingga tekshirish",
    "t4.note": "Havola ochilmaydi va hech qayerga yuborilmaydi: faqat uning manzili tahlil qilinadi.",
    "t4.label": "Havola",
    "t4.btn": "Tekshirish",
    "t4.disclaimer": "Bu manzil belgilariga qarab qo‘pol baho, kafolat emas. Shubhangiz bo‘lsa, havolani ochmang.",
    "ph.empty": "Havolani kiriting.",
    "ph.invalid": "Havolaga o‘xshamaydi.",
    "ph.ok": "Manzilda fishingning aniq belgilari topilmadi.",
    "ph.warn": "Shubhali belgilar bor.",
    "ph.bad": "Xavf yuqori: bu havolani ochmang.",
    "ph.r.http": "Shifrlash yo‘q: manzil https emas, http bilan boshlanadi.",
    "ph.r.ip": "Sayt nomi o‘rniga IP-manzil ko‘rsatilgan.",
    "ph.r.at": "Manzilda «@» bor: undan oldingi qismni brauzer e’tiborsiz qoldiradi, haqiqiy sayt keyin ko‘rsatilgan.",
    "ph.r.puny": "Domenda xn-- bor (boshqa alifbolarning o‘xshash harflari): mashhur saytlar shunday qalbakilashtiriladi.",
    "ph.r.subs": "Subdomenlar juda ko‘p.",
    "ph.r.hyph": "Domenda defislar ko‘p.",
    "ph.r.long": "Manzil juda uzun.",
    "ph.r.short": "Qisqartirilgan havola: haqiqiy manzil yashirilgan.",
    "ph.r.tld": "Bu domen zonasi ko‘pincha ommaviy xabarlar va aldov uchun ishlatiladi.",
    "ph.r.brand": "«{brand}» ga taqlid qilishga o‘xshaydi: haqiqiy sayt boshqa domenda.",
    "ph.r.port": "Nostandart port.",
    "ph.r.pct": "Kodlangan belgilar (%xx) ko‘p: haqiqiy manzil shunday yashiriladi.",
    "ph.r.kw": "Manzilda login, verify, secure kabi so‘zlar bor: soxta kirish sahifalari shunday ko‘rinadi.",

    "news.title": "Yangiliklar va maslahatlar",
    "news.lead": "IT sohasida ishlamaydiganlar uchun oddiy xavfsizlik qoidalari.",
    "news.later": "Yangiliklar lentasi keyinroq paydo bo‘ladi: bu yerda so‘nggi sizib chiqishlar va zaifliklar tahlili bo‘ladi.",
    "n1.t": "Parol menejeri",
    "n1.d": "U noyob va uzun parollarni yaratadi va saqlaydi. Faqat bitta asosiy parolni eslab qolish kifoya.",
    "n2.t": "Ikki bosqichli himoya",
    "n2.d": "Uni pochta, bank va messenjerlarda yoqing. SMS’dan ko‘ra autentifikator ilovasi yaxshiroq.",
    "n3.t": "Yangilanishlar",
    "n3.d": "Tizim va ilovalarni yangilab turing: ko‘pchilik buzishlar allaqachon ma’lum bo‘lgan teshiklardan foydalanadi.",
    "n4.t": "Kodlarni hech kimga aytmang",
    "n4.d": "SMS’dagi kod faqat sizga kerak. Bank va qo‘llab-quvvatlash xizmati uni so‘ramaydi.",
    "n5.t": "Zaxira nusxalar",
    "n5.d": "Muhim fayllar nusxasini kompyuterdan alohida saqlang. Bu shifrlovchi viruslardan asraydi.",
    "n6.t": "Ommaviy Wi-Fi",
    "n6.d": "Kafe va aeroportlarda zarurat bo‘lmasa bank va pochtaga kirmang. VPN yoqing yoki mobil internetdan foydalaning.",

    "pf.title": "Portfolio va kontaktlar",
    "pf.lead": "Bu saytni kim yaratmoqda, nima ustida ishlayapti va qanday bog‘lanish mumkin.",
    "pf.about": "Men haqimda",
    "pf.skills": "Ko‘nikmalar",
    "pf.projects": "Loyihalar",
    "pf.contact": "Men bilan bog‘lanish",
    "cf.name": "Ism",
    "cf.email": "Javob uchun pochta",
    "cf.msg": "Xabar",
    "cf.send": "Yuborish",
    "cf.note": "Xabar saytda saqlanadi, egasi uni admin-panelda o‘qiydi.",
    "cf.bad.name": "Ismni kiriting (80 belgigacha).",
    "cf.bad.email": "Pochta manzilini tekshiring.",
    "cf.bad.msg": "Xabar yozing (10 dan 2000 belgigacha).",
    "cf.fast": "Juda tez. Bir necha soniya kutib, yana bosing.",
    "cf.noto": "Qabul qiluvchi manzili sayt egasi tomonidan hali sozlanmagan.",
    "cf.ok": "Xabar yuborildi. Rahmat!",
    "cf.rate": "Xabarlar juda ko‘p. Keyinroq urinib ko‘ring.",
    "cf.err": "Yuborib bo‘lmadi. Yana urinib ko‘ring.",

    "auth.login": "Kirish",
    "auth.signup": "Ro‘yxatdan o‘tish",
    "auth.account": "Akkaunt",
    "auth.logout": "Chiqish",
    "au.login.title": "Kirish",
    "au.login.lead": "Akkauntingizga kiring.",
    "au.signup.title": "Ro‘yxatdan o‘tish",
    "au.signup.lead": "Tasdiqlash havolasini pochtangizga yuboramiz.",
    "au.verify.title": "Pochtani tasdiqlash",
    "au.verify.lead": "Bir soniya.",
    "au.account.title": "Akkaunt",
    "au.account.lead": "Saytdagi profilingiz.",
    "au.email": "Pochta",
    "au.password": "Parol",
    "au.pw.hint": "Kamida 12 belgi. Bir necha so‘zdan iborat parol-ibora yaxshiroq.",
    "au.btn.login": "Kirish",
    "au.btn.signup": "Akkaunt yaratish",
    "au.noacc": "Akkauntingiz yo‘qmi?",
    "au.has": "Akkauntingiz bormi?",
    "au.resend": "Xatni yana yuborish",
    "au.s.sent": "{email} manziliga xat yubordik. Pochtani tasdiqlash uchun undagi havolani oching. Havola 24 soat amal qiladi.",
    "au.s.resent": "Agar bunday akkaunt tasdiqlashni kutayotgan bo‘lsa, xat qayta yuborildi.",
    "au.s.wait": "Kuting…",
    "au.e.invalid": "Pochta yoki parol noto‘g‘ri.",
    "au.e.unverified": "Pochta tasdiqlanmagan. Xatdagi havolani oching yoki xatni yana yuboring.",
    "au.e.rate": "Urinishlar juda ko‘p. Biroz kutib, keyinroq urinib ko‘ring.",
    "au.e.bad_email": "Pochta manzilini tekshiring.",
    "au.e.pw_short": "Parol 12 belgidan qisqa.",
    "au.e.pw_long": "Parol 128 belgidan uzun.",
    "au.e.pw_email": "Parol pochta manziliga o‘xshamasligi kerak.",
    "au.e.mail_unavailable": "Xat yuborish hozir mavjud emas, ro‘yxatdan o‘tish vaqtincha yopiq.",
    "au.e.net": "Kirish serveriga ulanib bo‘lmadi. Kirish faqat ishga tushirilgan saytda ishlaydi, ochilgan faylda emas.",
    "au.e.generic": "Nimadir xato ketdi. Yana urinib ko‘ring.",
    "au.forgot.link": "Parolni unutdingizmi?",
    "au.forgot.title": "Parolni tiklash",
    "au.forgot.lead": "Pochtangizga yangi parol o‘rnatish uchun havola yuboramiz.",
    "au.forgot.btn": "Havolani yuborish",
    "au.forgot.sent": "Agar bunday akkaunt mavjud va pochta tasdiqlangan bo‘lsa, havolali xat yuborildi. Havola 1 soat amal qiladi.",
    "au.reset.title": "Yangi parol",
    "au.reset.lead": "Akkaunt uchun yangi parol o‘ylab toping.",
    "au.reset.new": "Yangi parol",
    "au.reset.btn": "Parolni saqlash",
    "au.reset.ok": "Parol o‘zgartirildi, avvalgi barcha kirishlar yopildi. Endi kirishingiz mumkin.",
    "au.reset.bad": "Havola yaroqsiz yoki eskirgan. Kirish sahifasida yangisini so‘rang.",
    "au.chg.title": "Parolni o‘zgartirish",
    "au.chg.cur": "Joriy parol",
    "au.chg.note": "O‘zgartirgandan keyin boshqa barcha kirishlar yopiladi, pochtangizga xabar keladi.",
    "au.chg.btn": "Parolni o‘zgartirish",
    "au.chg.ok": "Parol o‘zgartirildi. Boshqa kirishlar yopildi, pochtaga xabar yuborildi.",
    "au.e.invalid_current": "Joriy parol noto‘g‘ri.",
    "au.e.pw_same": "Yangi parol joriy parol bilan bir xil.",
    "au.e.invalid_token": "Havola yaroqsiz yoki eskirgan. Kirish sahifasida yangisini so‘rang.",
    "au.v.wait": "Havola tekshirilmoqda…",
    "au.v.ok": "Pochta tasdiqlandi. Endi kirishingiz mumkin.",
    "au.v.bad": "Havola yaroqsiz yoki eskirgan. Kirish sahifasida xatni qayta so‘rang.",
    "au.v.go": "Kirishga o‘tish",
    "au.a.as": "Siz quyidagi sifatida kirdingiz:",
    "au.a.admin": "Rol: administrator.",
    "au.a.user": "Rol: tashrif buyuruvchi.",

    "au.mfa.title": "Ikki bosqichli himoya",
    "au.mfa.lead": "Administrator uchun paroldan tashqari ilovadagi kod ham kerak.",
    "au.mfa.intro": "Autentifikator ilovasini o‘rnating (Google Authenticator, Aegis, Authy, 2FAS va shunga o‘xshash) va unga shu saytni qo‘shing.",
    "au.mfa.start": "Sozlashni boshlash",
    "au.mfa.secret": "Ilova uchun kalit (qo‘lda qo‘shing, «vaqt bo‘yicha» turi):",
    "au.mfa.open": "Ilovada ochish",
    "au.mfa.code": "Ilovadagi kod (6 raqam)",
    "au.mfa.enable": "Himoyani yoqish",
    "au.mfa.codes.title": "Zaxira kodlar",
    "au.mfa.codes.warn": "Bu 8 ta kodni ishonchli joyda saqlang (parol menejeri yoki qog‘oz). Har biri bir marta ishlaydi va telefon yo‘qolsa ilovadagi kodni almashtiradi. Ular boshqa ko‘rsatilmaydi.",
    "au.mfa.done": "Davom etish",
    "au.mfa.verify.intro": "Ilovadagi 6 xonali kodni yoki zaxira kodni kiriting.",
    "au.mfa.verify.code": "Kod",
    "au.mfa.verify.btn": "Tasdiqlash",
    "au.e.mfa.invalid": "Kod noto‘g‘ri yoki allaqachon ishlatilgan. Ilovadagi keyingi kodni kuting.",
    "au.e.mfa.mfa_unavailable": "Ikki bosqichli himoya serverda sozlanmagan (TOTP_KEY siri yo‘q).",
    "au.e.mfa.already_enabled": "Himoya allaqachon yoqilgan.",
    "au.e.mfa.no_setup": "Avval sozlashni boshlang.",
    "au.a.mfa.ok": "Ikki bosqichli himoya yoqilgan, ikkinchi bosqich o‘tilgan.",
    "au.a.mfa.need": "Admin-panelga kirish uchun ikkinchi bosqich kerak.",
    "au.a.mfa.enroll": "Ikki bosqichli himoya hali sozlanmagan.",
    "au.a.mfa.go": "Ikkinchi bosqichni o‘tish",

    "e404.lead": "Bunday sahifa yo‘q. Havola eskirgan bo‘lishi mumkin.",
    "e404.home": "Bosh sahifaga",
    "au.admin.title": "Admin-panel",
    "au.admin.lead": "Kontent, xabarlar, foydalanuvchilar va jurnal.",
  },
};

const LANG_KEY = "site-lang";
let currentLang = "ru";

// Перевод по ключу с подстановками {имя}. Если ключа нет — возвращает сам ключ.
function t(key, vars) {
  const dict = I18N[currentLang] || I18N.ru;
  let s = dict[key] ?? I18N.ru[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

// Тексты из базы с узбекским вариантом: <h3 data-uz="...">русский текст</h3>.
// Русский запоминается при первом проходе, чтобы можно было вернуться.
function applyUz(root = document) {
  root.querySelectorAll("[data-uz]").forEach((el) => {
    if (el.dataset.ru === undefined) el.dataset.ru = el.textContent;
    el.textContent = currentLang === "uz" && el.dataset.uz ? el.dataset.uz : el.dataset.ru;
  });
}

function applyLang(lang) {
  currentLang = I18N[lang] ? lang : "ru";
  document.documentElement.lang = currentLang;
  applyUz();
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const text = I18N[currentLang][el.dataset.i18n];
    if (text !== undefined) el.textContent = text;
  });
  document.querySelectorAll(".lang button").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.lang === currentLang));
  });
  try { localStorage.setItem(LANG_KEY, currentLang); } catch (_) { /* приватный режим */ }
  document.dispatchEvent(new CustomEvent("langchange", { detail: currentLang }));
}

function initLang() {
  let saved = "ru";
  try { saved = localStorage.getItem(LANG_KEY) || "ru"; } catch (_) {}
  document.querySelectorAll(".lang button").forEach((b) => {
    b.addEventListener("click", () => applyLang(b.dataset.lang));
  });
  applyLang(saved);
}

function initMenu() {
  const btn = document.querySelector(".menu-btn");
  const nav = document.getElementById("nav");
  if (!btn || !nav) return;
  btn.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    btn.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.classList.contains("open")) {
      nav.classList.remove("open");
      btn.setAttribute("aria-expanded", "false");
      btn.focus();
    }
  });
}

// Фильтр статей на странице блога.
function initFilter() {
  const chips = document.querySelectorAll("[data-filter]");
  const posts = document.querySelectorAll("#posts .post");
  if (!chips.length) return;
  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const f = chip.dataset.filter;
      chips.forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
      posts.forEach((p) => { p.hidden = f !== "all" && p.dataset.tag !== f; });
    });
  });
}

window.CZ = { t, has: (key) => key in I18N.ru, applyUz };

document.addEventListener("DOMContentLoaded", () => {
  initLang();
  initMenu();
  initFilter();
  const y = document.getElementById("year");
  if (y) y.textContent = new Date().getFullYear();
});
