-- Переводы начальных статей и портфолио. Заполняют только пустые поля: введённое в админке не затирается.
UPDATE posts SET title_en = 'Write-up: SQL injection in DVWA (Low level)', summary_en = 'A step-by-step walkthrough of the vulnerability in the DVWA training lab: from testing the input to dumping a table and fixing the code.', body_en = '<p>DVWA (Damn Vulnerable Web Application) is an intentionally vulnerable application for learning. Run it only on your own computer. Attacking other people’s sites is not allowed, not even for practice. Read <a href="/blog/sql-injection">the article on what SQL injection is</a> first.</p>

<h2>Setting up the lab</h2>
<ol>
  <li>Install Docker and start the lab:
<pre><code>docker run --rm -it -p 8080:80 vulnerables/web-dvwa</code></pre></li>
  <li>Open <code>http://localhost:8080</code>, press <em>Create / Reset Database</em> and log in: <code>admin</code> / <code>password</code>.</li>
  <li>In <em>DVWA Security</em> set the level to <strong>Low</strong>.</li>
  <li>Open the <em>SQL Injection</em> section.</li>
</ol>

<h2>Step 1. Normal behaviour</h2>
<p>Type <code>1</code> into the <em>User ID</em> field. The application shows the first and last name of the user with that ID. So the input goes into a query that looks roughly like this:</p>
<pre><code>SELECT first_name, last_name FROM users WHERE user_id = ''$id'';</code></pre>

<h2>Step 2. Does the query break?</h2>
<p>Type a single quote: <code>1''</code>. If the application returns an SQL error, the quote closed the string inside the query, which means the input is not escaped. This is the first sign of the vulnerability.</p>

<h2>Step 3. Changing the condition</h2>
<p>Type:</p>
<pre><code>1'' OR ''1''=''1</code></pre>
<p>The query becomes <code>... WHERE user_id = ''1'' OR ''1''=''1''</code>. The condition is always true, and the application prints every user in the table.</p>

<h2>Step 4. Reading another table</h2>
<p>The <code>UNION</code> operator appends one more query to the result. The number and order of columns must match: the original query has two.</p>
<pre><code>1'' UNION SELECT user, password FROM users#</code></pre>
<p>In MySQL the <code>#</code> character starts a comment and drops the tail of the original query. DVWA answers with user names and their password hashes. This shows the real consequence: a form that was meant to show a name dumps a table with credentials.</p>

<h2>Step 5. What we saw in the hashes</h2>
<p>The passwords are stored as unsalted MD5 hashes. Such a hash does not protect a password: simple ones are found in ready-made tables within seconds. Proper storage uses slow salted algorithms (bcrypt, scrypt, Argon2). You can compute MD5 and SHA-256 to compare in the <a href="/decode#hash">hash tool</a> on this site.</p>

<h2>How to fix it</h2>
<p>The vulnerable code glues a string together. The fix is a parameterized query:</p>
<pre><code>$stmt = $pdo-&gt;prepare(''SELECT first_name, last_name FROM users WHERE user_id = ?'');
$stmt-&gt;execute([$id]);</code></pre>
<p>In DVWA itself the <em>Medium</em>, <em>High</em> and <em>Impossible</em> levels show how the protection gets stronger: from simple escaping to parameterized queries at the Impossible level. Compare their source with the <em>View Source</em> button.</p>

<h2>Takeaways</h2>
<ul>
  <li>A single quote in a field is a quick test for the vulnerability.</li>
  <li><code>OR ''1''=''1</code> changes the condition, <code>UNION SELECT</code> reads other tables.</li>
  <li>The fix is parameterized queries, not filtering characters.</li>
  <li>Passwords must not be stored as unsalted MD5.</li>
</ul>' WHERE slug = 'dvwa-sql-injection' AND body_en IS NULL;
UPDATE posts SET title_en = 'How to spot phishing: five signs', summary_en = 'A one-minute check of an email or message: what to look at before you click a link.', body_en = '<p>Phishing is a scam that makes you hand over a password, an SMS code or card details yourself. The email or message looks real: a “bank”, a “delivery service”, “support”. Most often the attacker counts not on clever technology but on haste and inattention.</p>

<h2>1. Urgency and threats</h2>
<p>“Your account will be blocked in an hour”, “confirm the payment immediately”. Real services rarely demand action within minutes. If someone is rushing you, stop: it is a trick so that you have no time to think.</p>

<h2>2. A suspicious sender or link address</h2>
<p>Look at the whole domain, not at the name. Typical substitutions:</p>
<ul>
  <li>an extra or replaced letter: <code>paypa1.com</code>, <code>arnazon.com</code>;</li>
  <li>a brand in a subdomain: <code>paypal.security-check.example</code>, where the real domain is <code>security-check.example</code>;</li>
  <li>numbers instead of a name: <code>http://185.12.34.56/login</code>;</li>
  <li>the <code>@</code> character inside a link: the browser ignores everything before it.</li>
</ul>
<p>On a computer, hover over the link and look at the address at the bottom of the window. On a phone, press and hold the link. For a quick test there is a <a href="/decode#phish">link check</a> on this site.</p>

<h2>3. A request for a password, code or card details</h2>
<p>Banks and large services do not ask for an SMS code, password or CVV by email, in a messenger or by phone. An SMS code is only for you, to confirm an action you started yourself.</p>

<h2>4. An unexpected attachment</h2>
<p>Archives, documents that say “enable macros”, <code>.exe</code> and <code>.scr</code> files from strangers are a common way to deliver malware. If an attachment arrives unexpectedly, check with the sender through another channel.</p>

<h2>5. Oddities in the text and design</h2>
<p>A faceless “Dear customer”, mistakes, a message not in your language, a logo of the wrong colour. One sign proves nothing, but several together are a reason to be careful.</p>

<h2>What to do if in doubt</h2>
<ol>
  <li>Don’t open the link from the message. Go to the service yourself: type the address or use a bookmark.</li>
  <li>Call the organisation using the number from its official site.</li>
  <li>If you have already entered a password, change it at once, also on other sites where you reused it, and turn on two-factor protection.</li>
  <li>If you gave away card details, call the bank and block the card.</li>
  <li>Forward the email to the service’s security team or mark it as phishing in your mail.</li>
</ol>' WHERE slug = 'phishing-signs' AND body_en IS NULL;
UPDATE posts SET title_en = 'What is SQL injection and how to protect against it', summary_en = 'How an application turns user input into a database command, and why parameterized queries solve the problem.', body_en = '<p>SQL injection (SQLi) is a vulnerability where data from a user gets into an SQL query as part of the command itself. The attacker changes the meaning of the query: reads other people’s data, bypasses login or changes records. The vulnerability is old but still found in real applications.</p>

<h2>How it works</h2>
<p>Imagine a login form. The application builds the query by gluing strings:</p>
<pre><code>query = "SELECT * FROM users WHERE name = ''" + name + "'' AND pass = ''" + password + "''"</code></pre>
<p>If the user enters the name <code>admin''--</code>, the query turns into:</p>
<pre><code>SELECT * FROM users WHERE name = ''admin''--'' AND pass = ''''</code></pre>
<p>The <code>--</code> characters start a comment, so the password check is thrown away. The database does not tell “data” from “command”: it got one string and ran all of it.</p>

<h2>What can happen</h2>
<ul>
  <li><strong>Data leak:</strong> reading tables the query was never meant to touch.</li>
  <li><strong>Authentication bypass:</strong> logging in without a password.</li>
  <li><strong>Changing or deleting data.</strong></li>
  <li><strong>Further attack</strong> on the server if the database account has too many rights.</li>
</ul>

<h2>How to protect</h2>
<h3>1. Parameterized queries</h3>
<p>The main measure. The query and the data are sent to the database separately, so input never becomes part of the command:</p>
<pre><code>cursor.execute(
    "SELECT * FROM users WHERE name = %s AND pass_hash = %s",
    (name, pass_hash),
)</code></pre>
<p>Prepared statements do the same in any language and ORM, as long as you don’t build queries from strings by hand.</p>

<h3>2. Least privilege</h3>
<p>The account the application uses to connect to the database should be able to do only what is needed. A site that reads news does not need the right to drop tables.</p>

<h3>3. Input validation</h3>
<p>If a field must be a number, convert it to a number. Validation is an extra layer, not a replacement for parameters: a list of “bad characters” can always be bypassed.</p>

<h3>4. Don’t show database errors</h3>
<p>Detailed SQL error messages tell the attacker the structure of the query. Show the user a general message and write the details to a log.</p>

<h3>5. A WAF as an extra layer</h3>
<p>A web application firewall (for example Cloudflare rules) stops typical attempts but does not fix the code. The vulnerability has to be closed in the application itself.</p>

<h2>Where to practise safely</h2>
<p>Try attacks only on your own or purpose-built training labs: DVWA, OWASP Juice Shop, TryHackMe rooms. Testing other people’s sites without permission is illegal. For a practical example see the write-up <a href="/blog/dvwa-sql-injection">SQL injection in DVWA</a>.</p>' WHERE slug = 'sql-injection' AND body_en IS NULL;
UPDATE posts SET title_en = 'A strong password: why length beats complexity', summary_en = 'How to measure password strength in bits, why “P@ssw0rd!” is weak and what really protects an account.', body_en = '<p>The “capital letter, digit and special character” rule produced passwords that are hard to remember and easy to guess: <code>P@ssw0rd!</code> passes every site check but sits at the top of cracking dictionaries. A password’s strength comes from length and unpredictability.</p>

<h2>How to measure strength</h2>
<p>For a randomly chosen password, the number of variants is the alphabet size raised to the power of the length. It is convenient to count in bits of entropy: <code>length × log₂(alphabet size)</code>. Each extra bit doubles the number of attempts.</p>
<table>
  <thead><tr><th>Password</th><th>Calculation</th><th>Entropy</th></tr></thead>
  <tbody>
    <tr><td>8 random characters out of 94 printable</td><td>8 × 6.55</td><td>≈ 52 bits</td></tr>
    <tr><td>4 random words from a list of 7776</td><td>4 × 12.92</td><td>≈ 52 bits</td></tr>
    <tr><td>5 random words</td><td>5 × 12.92</td><td>≈ 65 bits</td></tr>
    <tr><td>16 random lowercase letters</td><td>16 × 4.70</td><td>≈ 75 bits</td></tr>
    <tr><td>6 random words</td><td>6 × 12.92</td><td>≈ 78 bits</td></tr>
  </tbody>
</table>
<p>The calculation holds only for a truly random choice. A password invented by a person (<code>Tashkent2026!</code>) is far weaker than its “formula”: attackers try words, dates, letters replaced by digits and a “!” at the end.</p>

<h2>What to do in practice</h2>
<ol>
  <li><strong>At least 14–16 characters</strong> for important accounts. Longer for email and banking.</li>
  <li><strong>Passphrase:</strong> 5–6 random words (the diceware method) are easier to remember than a jumble of characters and strong enough.</li>
  <li><strong>Uniqueness matters more than complexity.</strong> One password on several sites means a leak from one opens all the others.</li>
  <li><strong>A password manager</strong> generates and stores long random passwords. You only remember the master one.</li>
  <li><strong>Two-factor protection</strong> (an authenticator app or a hardware key) saves you even if the password leaks. SMS codes are better than nothing but weaker than an app.</li>
  <li><strong>Check for leaks:</strong> the Have I Been Pwned service shows whether your address appeared in known leaks.</li>
</ol>

<h2>What not to do</h2>
<ul>
  <li>Change the password every 30 days for no reason: people start adding a digit at the end. Change it when you suspect a leak.</li>
  <li>Keep passwords in unprotected notes or in chats.</li>
  <li>Use personal data: name, date of birth, phone number.</li>
</ul>

<h2>Try it yourself</h2>
<p>The <a href="/decode#pwd">tools section</a> has a password check and a generator. Everything is computed in your browser, the password is sent nowhere. Still, it is better not to type real important passwords into any online check: try ones with a similar structure.</p>' WHERE slug = 'strong-password' AND body_en IS NULL;
UPDATE posts SET title_uz = 'Tahlil: DVWA’da SQL-inyeksiya (Low daraja)', summary_uz = 'DVWA öquv stendidagi zaiflikning bosqiçma-bosqiç tahlili: kiritişni tekşirişdan jadvalni çiqarib oliş va tuzatişgaça.', body_uz = '<p>DVWA (Damn Vulnerable Web Application) — öqiş uçun ataylab zaif qilingan ilova. Uni faqat öz kompyuteringizda işga tuşiring. Begona saytlarga, maşq uçun bölsa ham, hujum qilib bölmaydi. Avval <a href="/blog/sql-injection">SQL-inyeksiya nima ekanligi haqidagi maqolani</a> öqing.</p>

<h2>Stendni tayyorlaş</h2>
<ol>
  <li>Docker örnating va stendni işga tuşiring:
<pre><code>docker run --rm -it -p 8080:80 vulnerables/web-dvwa</code></pre></li>
  <li><code>http://localhost:8080</code> manzilini oçing, <em>Create / Reset Database</em> tugmasini bosing va kiring: <code>admin</code> / <code>password</code>.</li>
  <li><em>DVWA Security</em> bölimida darajani <strong>Low</strong> qiling.</li>
  <li><em>SQL Injection</em> bölimini oçing.</li>
</ol>

<h2>1-qadam. Odatiy holat</h2>
<p><em>User ID</em> maydoniga <code>1</code> kiriting. Ilova şu identifikatorli foydalanuvçining ismi va familiyasini körsatadi. Demak, kiritilgan qiymat taxminan quyidagi sörovga tuşadi:</p>
<pre><code>SELECT first_name, last_name FROM users WHERE user_id = ''$id'';</code></pre>

<h2>2-qadam. Sörov buziladimi</h2>
<p>Bitta qöştirnoq kiriting: <code>1''</code>. Ilova SQL xatosini qaytarsa, qöştirnoq sörovdagi satrni yopgan, yaʼni kiritiş ekranlanmaydi. Bu zaiflikning birinçi belgisi.</p>

<h2>3-qadam. Şartni özgartiramiz</h2>
<p>Kiriting:</p>
<pre><code>1'' OR ''1''=''1</code></pre>
<p>Sörov <code>... WHERE user_id = ''1'' OR ''1''=''1''</code> körinişiga keladi. Şart doim rost va ilova jadvaldagi barça foydalanuvçilarni çiqaradi.</p>

<h2>4-qadam. Boşqa jadvalni öqiymiz</h2>
<p><code>UNION</code> operatori natijaga yana bir sörovni qöşadi. Ustunlar soni va tartibi mos kelişi kerak: asl sörovda ular ikkita.</p>
<pre><code>1'' UNION SELECT user, password FROM users#</code></pre>
<p>MySQL’da <code>#</code> belgisi izohni boşlaydi va asl sörovning qolganini taşlab yuboradi. DVWA javobida foydalanuvçi nomlari va parol xeşlarini çiqaradi. Bu haqiqiy oqibatni körsatadi: ism körsatişi kerak bölgan şakldan hisob maʼlumotlari jadvali çiqib ketadi.</p>

<h2>5-qadam. Xeşlarda nimani kördik</h2>
<p>Parollar tuzsiz MD5 xeşi sifatida saqlanadi. Bunday xeş parolni himoya qilmaydi: oddiy parollar tayyor jadvallardan soniyalarda topiladi. Töğri saqlaş — tuzli sekin algoritmlar (bcrypt, scrypt, Argon2). Solişririş uçun MD5 va SHA-256 ni şu saytdagi <a href="/decode#hash">xeş vositasida</a> hisoblaş mumkin.</p>

<h2>Qanday tuzatiladi</h2>
<p>Zaif kod satrni ulab yasaydi. Tuzatiş — parametrli sörov:</p>
<pre><code>$stmt = $pdo-&gt;prepare(''SELECT first_name, last_name FROM users WHERE user_id = ?'');
$stmt-&gt;execute([$id]);</code></pre>
<p>DVWA’ning özida <em>Medium</em>, <em>High</em> va <em>Impossible</em> darajalari himoya qanday kuçayişini körsatadi: oddiy ekranlaşdan Impossible darajasidagi parametrli sörovlargaça. Ularning kodini <em>View Source</em> tugmasi bilan solişriring.</p>

<h2>Xulosa</h2>
<ul>
  <li>Maydondagi bitta qöştirnoq — zaiflikni tez sinaş usuli.</li>
  <li><code>OR ''1''=''1</code> şartni özgartiradi, <code>UNION SELECT</code> boşqa jadvallarni öqiydi.</li>
  <li>Töğri tuzatiş — belgilarni filtrlaş emas, parametrli sörovlar.</li>
  <li>Parollarni tuzsiz MD5 sifatida saqlab bölmaydi.</li>
</ul>' WHERE slug = 'dvwa-sql-injection' AND body_uz IS NULL;
UPDATE posts SET title_uz = 'Fişingni qanday aniqlaş mumkin: beşta belgi', summary_uz = 'Xat yoki xabarni bir daqiqada tekşiriş: havolani bosişdan oldin nimaga qaraş kerak.', body_uz = '<p>Fişing — sizni parol, SMS kodi yoki karta maʼlumotlarini öz qölingiz bilan berişga majbur qiladigan aldov. Xat yoki xabar haqiqiydek körinadi: “bank”, “yetkazib beriş”, “qöllab-quvvatlaş xizmati”. Hujumçi köpinça murakkab texnikaga emas, şoşqaloqlik va eʼtiborsizlikka tayanadi.</p>

<h2>1. Şoşilinçlik va tahdid</h2>
<p>“Akkauntingiz bir soatdan keyin bloklanadi”, “tölovni zudlik bilan tasdiqlang”. Haqiqiy xizmatlar daqiqalar içida harakat qilişni kamdan-kam talab qiladi. Sizni şoşirişsa, töxtang: bu öylaşga ulgurmasligingiz uçun qilingan usul.</p>

<h2>2. Yuboruvçi yoki havolaning şubhali manzili</h2>
<p>Nomga emas, domenning hammasiga qarang. Odatiy almaştirişlar:</p>
<ul>
  <li>ortiqça yoki almaştirilgan harf: <code>paypa1.com</code>, <code>arnazon.com</code>;</li>
  <li>brend ichki domenda: <code>paypal.security-check.example</code>, bu yerda haqiqiy domen — <code>security-check.example</code>;</li>
  <li>nom örniga raqamli manzil: <code>http://185.12.34.56/login</code>;</li>
  <li>havola içidagi <code>@</code> belgisi: brauzer undan oldingisini hisobga olmaydi.</li>
</ul>
<p>Kompyuterda kursorni havola ustiga olib boring va oyna pastidagi manzilga qarang. Telefonda havolani bosib turing. Tez tekşiriş uçun şu saytda <a href="/decode#phish">havola tekşiruvi</a> bor.</p>

<h2>3. Parol, kod yoki karta maʼlumotini söraş</h2>
<p>Bank va yirik xizmatlar SMS kodi, parol yoki CVV’ni poçta, messenjer yoki telefon orqali söramaydi. SMS kodi faqat özingiz boşlagan amalni tasdiqlaş uçun kerak.</p>

<h2>4. Kutilmagan ilova fayl</h2>
<p>Arxivlar, “makrosni yoqing” degan hujjatlar, notaniş odamlardan kelgan <code>.exe</code> va <code>.scr</code> fayllari — zararli dastur yetkaziş usuli. Fayl kutilmaganda kelsa, yuboruvçidan boşqa yöl bilan aniqlaştiring.</p>

<h2>5. Matn va bezakdagi ğalatiliklar</h2>
<p>Umumiy “Hurmatli mijoz”, xatolar, siznikidan boşqa tilda murojaat, notöğri rangdagi logotip. Bitta belgi heç narsani isbotlamaydi, lekin bir neçtasi birga — huşyor bölişga sabab.</p>

<h2>Şubhalansangiz nima qiliş kerak</h2>
<ol>
  <li>Xabardagi havolani oçmang. Xizmat saytiga özingiz kiring: manzilni qölda tering yoki xatçöpni oçing.</li>
  <li>Taşkilotga uning rasmiy saytidagi raqam orqali qöngiroq qiling.</li>
  <li>Parolni kiritib qöygan bölsangiz, darhol almaştiring, u takrorlangan boşqa saytlarda ham, va ikki bosqiçli himoyani yoqing.</li>
  <li>Karta maʼlumotlarini bergan bölsangiz, bankka qöngiroq qilib kartani bloklang.</li>
  <li>Xatni xizmatning xavfsizlik bölimiga yuboring yoki poçtada fişing deb belgilang.</li>
</ol>' WHERE slug = 'phishing-signs' AND body_uz IS NULL;
UPDATE posts SET title_uz = 'SQL-inyeksiya nima va undan qanday himoyalaniş mumkin', summary_uz = 'Ilova foydalanuvçi kiritgan matnni qanday qilib maʼlumotlar bazasi buyruğiga aylantiradi va nega parametrli sörovlar muammoni hal qiladi.', body_uz = '<p>SQL-inyeksiya (SQL injection, SQLi) — foydalanuvçidan kelgan maʼlumot SQL sörovga buyruqning bir qismi sifatida tuşadigan zaiflik. Hujumçi sörov maʼnosini özgartiradi: begona maʼlumotni öqiydi, kirişni çetlab ötadi yoki yozuvlarni özgartiradi. Zaiflik eski, lekin haqiqiy ilovalarda haliyam uçraydi.</p>

<h2>Bu qanday işlaydi</h2>
<p>Kiriş şaklini tasavvur qiling. Ilova sörovni satrlarni ulab yasaydi:</p>
<pre><code>query = "SELECT * FROM users WHERE name = ''" + name + "'' AND pass = ''" + password + "''"</code></pre>
<p>Foydalanuvçi ism örniga <code>admin''--</code> kiritsa, sörov quyidagiça böladi:</p>
<pre><code>SELECT * FROM users WHERE name = ''admin''--'' AND pass = ''''</code></pre>
<p><code>--</code> belgilari izohni boşlaydi, şuning uçun parol tekşiruvi taşlab yuboriladi. Baza “maʼlumot”ni “buyruq”dan ajratmaydi: u bitta satr oldi va hammasini bajardi.</p>

<h2>Nima bölişi mumkin</h2>
<ul>
  <li><strong>Maʼlumot sizib çiqişi:</strong> sörov tegmasligi kerak bölgan jadvallarni öqiş.</li>
  <li><strong>Avtorizatsiyani çetlab ötiş:</strong> parolsiz kiriş.</li>
  <li><strong>Maʼlumotni özgartiriş yoki öçiriş.</strong></li>
  <li><strong>Serverga keyingi hujum</strong>, agar baza hisobining huquqlari juda köp bölsa.</li>
</ul>

<h2>Qanday himoyalaniş kerak</h2>
<h3>1. Parametrli sörovlar</h3>
<p>Asosiy çora. Sörov va maʼlumot bazaga alohida uzatiladi, şuning uçun kiritilgan matn heç qaçon buyruqqa aylanmaydi:</p>
<pre><code>cursor.execute(
    "SELECT * FROM users WHERE name = %s AND pass_hash = %s",
    (name, pass_hash),
)</code></pre>
<p>Sörovlarni qölda satrlardan yiğmasangiz, istalgan til va ORM’dagi prepared statements ham xuddi şuni qiladi.</p>

<h3>2. Minimal huquqlar</h3>
<p>Ilova bazaga ulanadigan hisob faqat kerakli işni qila olişi lozim. Yangiliklarni öqiydigan saytga jadval öçiriş huquqi kerak emas.</p>

<h3>3. Kiritilgan maʼlumotni tekşiriş</h3>
<p>Maydon son bölişi kerak bölsa, uni songa aylantiring. Tekşiriş — qöşimça qatlam, parametrlaş örnini bosmaydi: “yomon belgilar” röyxatini doim çetlab ötiş mumkin.</p>

<h3>4. Baza xatolarini körsatmaslik</h3>
<p>SQL xatolarining batafsil matni hujumçiga sörov tuzilişini aytib beradi. Foydalanuvçiga umumiy xabar körsating, tafsilotlarni jurnalga yozing.</p>

<h3>5. WAF qöşimça qatlam sifatida</h3>
<p>Veb-fayrvol (masalan, Cloudflare qoidalari) odatiy urinişlarni töxtatadi, lekin kodni tuzatmaydi. Zaiflikni ilovaning özida yopiş kerak.</p>

<h2>Qayerda xavfsiz maşq qiliş mumkin</h2>
<p>Hujumlarni faqat özingizning yoki maxsus öquv stendlarida sinang: DVWA, OWASP Juice Shop, TryHackMe xonalari. Begona saytlarni ruxsatsiz tekşiriş qonunga zid. Amaliy misol uçun <a href="/blog/dvwa-sql-injection">DVWA’da SQL-inyeksiya</a> tahlilini köring.</p>' WHERE slug = 'sql-injection' AND body_uz IS NULL;
UPDATE posts SET title_uz = 'Işonçli parol: nega uzunlik murakkablikdan muhimroq', summary_uz = 'Parol mustahkamligini bitlarda qanday hisoblaş, nega “P@ssw0rd!” zaif va akkauntni aslida nima himoya qiladi.', body_uz = '<p>“Katta harf, raqam va maxsus belgi” qoidasi eslab qoliş qiyin, topiş esa oson parollar yaratdi: <code>P@ssw0rd!</code> saytlarning barça tekşiruvidan ötadi, lekin tanlaş luğatlarining birinçi qatorlarida turadi. Parol mustahkamligini uzunlik va oldindan aytib bölmaslik belgilaydi.</p>

<h2>Mustahkamlik qanday ölçanadi</h2>
<p>Tasodifiy tanlangan parol uçun variantlar soni alifbo hajmining uzunlik darajasiga teng. Entropiya bitlarida hisoblaş qulay: <code>uzunlik × log₂(alifbo hajmi)</code>. Har bir qöşimça bit urinişlar sonini ikki baravar oşiradi.</p>
<table>
  <thead><tr><th>Parol</th><th>Hisob</th><th>Entropiya</th></tr></thead>
  <tbody>
    <tr><td>94 ta belgidan 8 ta tasodifiy belgi</td><td>8 × 6,55</td><td>≈ 52 bit</td></tr>
    <tr><td>7776 sözli röyxatdan 4 ta tasodifiy söz</td><td>4 × 12,92</td><td>≈ 52 bit</td></tr>
    <tr><td>5 ta tasodifiy söz</td><td>5 × 12,92</td><td>≈ 65 bit</td></tr>
    <tr><td>16 ta tasodifiy kiçik harf</td><td>16 × 4,70</td><td>≈ 75 bit</td></tr>
    <tr><td>6 ta tasodifiy söz</td><td>6 × 12,92</td><td>≈ 78 bit</td></tr>
  </tbody>
</table>
<p>Hisob faqat haqiqatan tasodifiy tanlov uçun töğri. Odam öylab topgan parol (<code>Tashkent2026!</code>) öz “formula”sidan ança zaif: hujumçilar sözlar, sanalar, harflarni raqamga almaştiriş va oxiriga “!” qöşişni sinaydi.</p>

<h2>Amalda nima qiliş kerak</h2>
<ol>
  <li>Muhim akkauntlar uçun <strong>kamida 14–16 belgi</strong>. Poçta va bank uçun undan uzun.</li>
  <li><strong>Parol ibora:</strong> 5–6 ta tasodifiy söz (diceware usuli) belgilar töplamidan köra oson eslab qolinadi va yetarliça mustahkam.</li>
  <li><strong>Noyoblik murakkablikdan muhimroq.</strong> Bir neça saytda bitta parol — bittasidan sizib çiqsa, qolganlari ham oçiladi degani.</li>
  <li><strong>Parol menejeri</strong> uzun tasodifiy parollar yaratadi va saqlaydi. Faqat asosiysini eslab qoliş kerak.</li>
  <li><strong>Ikki bosqiçli himoya</strong> (autentifikator ilovasi yoki apparat kalit) parol sizib çiqsa ham qutqaradi. SMS kodlari heç narsadan yaxşi, lekin ilovadan zaif.</li>
  <li><strong>Sizib çiqişlarni tekşiring:</strong> Have I Been Pwned xizmati manzilingiz maʼlum sizib çiqişlarda bor-yöqligini körsatadi.</li>
</ol>

<h2>Nima qilmaslik kerak</h2>
<ul>
  <li>Parolni sababsiz har 30 kunda almaştiriş: odamlar oxiriga raqam qöşa boşlaydi. Sizib çiqişdan şubhalanganda almaştiring.</li>
  <li>Parollarni himoyasiz qaydlarda yoki yozişmalarda saqlaş.</li>
  <li>Şaxsiy maʼlumotlardan foydalaniş: ism, tuğilgan sana, telefon raqami.</li>
</ul>

<h2>Özingiz sinab köring</h2>
<p><a href="/decode#pwd">Vositalar bölimida</a> parol tekşiruvi va generator bor. Hammasi brauzeringizda hisoblanadi, parol heç qayerga yuborilmaydi. Baribir haqiqiy muhim parollarni heç qanday onlayn tekşiruvga kiritmagan maʼqul: tuzilişi öxşaşini sinang.</p>' WHERE slug = 'strong-password' AND body_uz IS NULL;
INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('portfolio_en', '{"about": "My name is Shalbos. I work on cybersecurity and web development. This site is my project: here I collect articles, task write-ups and tools that I use myself.", "skills": ["Web application security", "OWASP Top 10", "HTML", "CSS", "JavaScript", "Git and GitHub", "Cloudflare", "TryHackMe", "Hack The Box"], "projects": [{"title": "CyberZen — this site", "label": "open source", "desc": "A bilingual cybersecurity site: blog, tools, protection with security headers and a CSP policy. The code is open on GitHub.", "url": "https://github.com/Shaxbozb9k/cyber-site"}]}', 1797552000);
INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('portfolio_uz', '{"about": "Mening ismim Şalbos. Men kiberxavfsizlik va veb-dasturlaş bilan şuğullanaman. Bu sayt mening loyiham: bu yerda maqolalar, masalalar tahlili va özim foydalanadigan vositalarni yiğaman.", "skills": ["Veb-ilovalar xavfsizligi", "OWASP Top 10", "HTML", "CSS", "JavaScript", "Git va GitHub", "Cloudflare", "TryHackMe", "Hack The Box"], "projects": [{"title": "CyberZen — şu sayt", "label": "open source", "desc": "Kiberxavfsizlik haqida ikki tilli sayt: blog, vositalar, sarlavhalar va CSP siyosati bilan himoya. Kodi GitHub’da oçiq.", "url": "https://github.com/Shaxbozb9k/cyber-site"}]}', 1797552000);
UPDATE tips SET title_en = 'Password manager', body_en = 'It creates and stores unique long passwords. You only need to remember one master password.', title_uz = 'Parol menejeri', body_uz = 'U noyob va uzun parollarni yaratadi va saqlaydi. Faqat bitta asosiy parolni eslab qoliş kifoya.' WHERE title = 'Менеджер паролей' AND title_en IS NULL;
UPDATE tips SET title_en = 'Two-factor protection', body_en = 'Turn it on for email, banking and messengers. An authenticator app is better than SMS.', title_uz = 'Ikki bosqiçli himoya', body_uz = 'Uni poçta, bank va messenjerlarda yoqing. SMS’dan köra autentifikator ilovasi yaxşiroq.' WHERE title = 'Двухфакторная защита' AND title_en IS NULL;
UPDATE tips SET title_en = 'Updates', body_en = 'Update your system and apps: most hacks use already known holes.', title_uz = 'Yangilanişlar', body_uz = 'Tizim va ilovalarni yangilab turing: köpçilik buzişlar allaqaçon maʼlum bölgan teşiklardan foydalanadi.' WHERE title = 'Обновления' AND title_en IS NULL;
UPDATE tips SET title_en = 'Never tell anyone your codes', body_en = 'An SMS code is for you only. The bank and support never ask for it.', title_uz = 'Kodlarni heç kimga aytmang', body_uz = 'SMS’dagi kod faqat sizga kerak. Bank va qöllab-quvvatlaş xizmati uni söramaydi.' WHERE title = 'Никому не называй коды' AND title_en IS NULL;
UPDATE tips SET title_en = 'Backups', body_en = 'Keep a copy of important files away from your computer. It saves you from ransomware.', title_uz = 'Zaxira nusxalar', body_uz = 'Muhim fayllar nusxasini kompyuterdan alohida saqlang. Bu şifrlovçi viruslardan asraydi.' WHERE title = 'Резервные копии' AND title_en IS NULL;
UPDATE tips SET title_en = 'Public Wi-Fi', body_en = 'In cafés and airports don’t open banking or email unless you must. Turn on a VPN or use mobile data.', title_uz = 'Ommaviy Wi-Fi', body_uz = 'Kafe va aeroportlarda zarurat bölmasa bank va poçtaga kirmang. VPN yoqing yoki mobil internetdan foydalaning.' WHERE title = 'Публичный Wi-Fi' AND title_en IS NULL;
