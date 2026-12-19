// Сообщения учебного терминала (help и ошибки) на языке урока. Движки пишут по-русски, здесь перевод.
// Вывод файлов и команд сюда не попадает: он берётся из описания лаборатории.
const TEXT = [
  // Linux: справка
  ["команды: ls cd", "buyruqlar: ls cd", "commands: ls cd"],
  ["система: sudo", "tizim: sudo", "system: sudo"],
  ["ls [-a] [-l] [путь] — список файлов (-a со скрытыми, -l подробно)", "ls [-a] [-l] [yöl] — fayllar röyxati (-a yaşirinlari bilan, -l batafsil)", "ls [-a] [-l] [path] — list files (-a with hidden, -l detailed)"],
  ["cd [путь] — перейти в папку (cd .. выше, cd ~ домой)", "cd [yöl] — papkaga ötiş (cd .. yuqoriga, cd ~ uyga)", "cd [path] — change folder (cd .. up, cd ~ home)"],
  ["cat файл — показать файл", "cat fayl — faylni körsatiş", "cat file — show a file"],
  ["grep [-i -c -n -v -r -o -E] шаблон файл — найти строки", "grep [-i -c -n -v -r -o -E] şablon fayl — qatorlarni topiş", "grep [-i -c -n -v -r -o -E] pattern file — find lines"],
  ["find [путь] [-name шаблон] [-type f|d] [-perm -4000|-o+w]", "find [yöl] [-name şablon] [-type f|d] [-perm -4000|-o+w]", "find [path] [-name pattern] [-type f|d] [-perm -4000|-o+w]"],
  ["base64 -d [файл] — раскодировать Base64", "base64 -d [fayl] — Base64 ni dekodlaş", "base64 -d [file] — decode Base64"],
  // Windows: справка
  ["команды: cd, dir", "buyruqlar: cd, dir", "commands: cd, dir"],
  ["команды из урока (Get-Process, netstat -ano, net user, reg query и другие) тоже работают", "darsdagi buyruqlar (Get-Process, netstat -ano, net user, reg query va boşqalar) ham işlaydi", "commands from the lesson (Get-Process, netstat -ano, net user, reg query and others) also work"],
  // ошибки
  [": нет такого файла или каталога", ": bunday fayl yoki katalog yöq", ": no such file or directory"],
  [": отказано в доступе", ": ruxsat berilmadi", ": permission denied"],
  ["отказано в доступе (нужен sudo)", "ruxsat berilmadi (sudo kerak)", "permission denied (sudo needed)"],
  [": это каталог", ": bu katalog", ": is a directory"],
  [": это не каталог", ": bu katalog emas", ": not a directory"],
  [": команда не найдена (набери help)", ": buyruq topilmadi (help deb yozing)", ": command not found (type help)"],
  [": файл не найден", ": fayl topilmadi", ": file not found"],
  [": папка не найдена", ": papka topilmadi", ": folder not found"],
  [": путь не найден", ": yöl topilmadi", ": path not found"],
  ["шаблон слишком длинный", "şablon juda uzun", "pattern is too long"],
  ["слишком сложный шаблон", "şablon juda murakkab", "pattern is too complex"],
  ["неверный шаблон", "şablon notöğri", "invalid pattern"],
  ["слишком длинный конвейер", "konveyer juda uzun", "pipeline is too long"],
  [" отсутствует в файле sudoers", " sudoers faylida yöq", " is not in the sudoers file"],
  [" может выполнять через sudo", " sudo orqali bajara oladi", " may run with sudo"],
  ["нет справки для ", "yordam yöq: ", "no help for "],
  ["; набери help", "; help deb yozing", "; type help"],
  ["использование: grep шаблон файл", "foydalaniş: grep şablon fayl", "usage: grep pattern file"],
  ["использование: findstr слово файл", "foydalaniş: findstr söz fayl", "usage: findstr word file"],
  ["использование: Select-String -Pattern слово -Path файл", "foydalaniş: Select-String -Pattern söz -Path fayl", "usage: Select-String -Pattern word -Path file"],
  ["здесь поддерживается только base64 -d", "bu yerda faqat base64 -d işlaydi", "only base64 -d is supported here"],
  ["это не Base64", "bu Base64 emas", "this is not Base64"],
].sort((a, b) => b[0].length - a[0].length);

export function say(lang, message) {
  const i = lang === "uz" ? 1 : lang === "en" ? 2 : 0;
  return i ? TEXT.reduce((s, t) => s.replaceAll(t[0], () => t[i]), message) : message;
}
