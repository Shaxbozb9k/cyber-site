"""Собирает списки стран и городов для формы регистрации из открытых данных GeoNames.

Запуск (нужен каталог с тремя файлами, скачанными с https://download.geonames.org/export/dump/):
    python -I scripts/make_cities.py <каталог>
Файлы в каталоге: cities5000.zip, countryInfo.txt, admin1CodesASCII.txt, alternateNamesV2.zip.
Результат: assets/data/countries.json и assets/data/cities/<КОД>.json (по файлу на страну).
Файл страны: {"r": [["Область", ["Город", ...]], ...]}, то есть города сгруппированы по областям (регионам первого уровня).
Данные GeoNames распространяются под лицензией CC BY 4.0 (https://www.geonames.org/), на странице регистрации указана ссылка.
Берутся города и посёлки с населением от 5 000 человек. Районы и кварталы внутри городов, исторические и заброшенные места
отбрасываются. Названия по-русски там, где они есть в GeoNames, иначе английские.
"""
import io, json, pathlib, re, sys, zipfile

if len(sys.argv) != 2:
    sys.exit(__doc__)
src = pathlib.Path(sys.argv[1])
out = pathlib.Path(__file__).resolve().parent.parent / "assets" / "data"

# страны: код и английское название (русские названия браузер берёт сам через Intl.DisplayNames)
countries = []
for line in (src / "countryInfo.txt").read_text(encoding="utf-8").splitlines():
    if not line or line.startswith("#"):
        continue
    p = line.split("\t")
    countries.append([p[0], p[4]])
countries.sort()

# города
# области (регионы первого уровня): "UZ.14" -> (geonameid, английское название)
regions = {}
for line in (src / "admin1CodesASCII.txt").read_text(encoding="utf-8").splitlines():
    p = line.split("\t")
    if len(p) >= 4:
        regions[p[0]] = (p[3], p[2] or p[1])

cities = {}  # geonameid -> (name, cc, ключ области)
# коды GeoNames, которые не являются городом или посёлком: PPLX район или квартал внутри города, PPLQ заброшенное,
# PPLH историческое, PPLW разрушенное, PPLR религиозное поселение, PPLF ферма, PPLL местность
NOT_A_CITY = {"PPLX", "PPLQ", "PPLH", "PPLW", "PPLR", "PPLF", "PPLL"}
with zipfile.ZipFile(src / "cities5000.zip") as z:
    with z.open("cities5000.txt") as f:
        for raw in io.TextIOWrapper(f, encoding="utf-8"):
            p = raw.rstrip("\n").split("\t")
            if p[7] in NOT_A_CITY:
                continue
            cities[p[0]] = (p[1], p[8], f"{p[8]}.{p[10]}")

wanted_ids = set(cities) | {gid for gid, _ in regions.values()}

# русские названия из alternateNamesV2: колонки id, geonameid, язык, название, предпочтительное, короткое, разговорное, историческое
best = {}  # geonameid -> (оценка, название)
with zipfile.ZipFile(src / "alternateNamesV2.zip") as z:
    with z.open("alternateNamesV2.txt") as f:
        for raw in io.TextIOWrapper(f, encoding="utf-8"):
            p = raw.rstrip("\n").split("\t")
            if len(p) < 8 or p[2] != "ru" or p[1] not in wanted_ids:
                continue
            if p[6] == "1" or p[7] == "1":  # разговорное и историческое пропускаем
                continue
            score = (2 if p[4] == "1" else 0) + (1 if p[5] != "1" else 0)
            if p[1] not in best or score > best[p[1]][0]:
                best[p[1]] = (score, p[3])

# составные названия вроде «Central 14th Street / Spring Road», «Seen (Kreis 3)» и «Батиньоль (квартал)» это части городов, а не города
PART_OF_CITY = re.compile(r" / |\((?:квартал|район|округ|микрорайон|городской район)\)|\bKreis \d|\bStation/", re.I)

by_cc = {}  # страна -> область -> множество городов
for gid, (name, cc, rkey) in cities.items():
    ru = best.get(gid, (0, None))[1]
    if PART_OF_CITY.search(ru or name):
        continue
    city = ru or name.removeprefix("gorod ").removeprefix("posëlok ").removeprefix("poselok ")
    if rkey in regions:
        rid, ren = regions[rkey]
        rname = best.get(rid, (0, None))[1] or ren
    else:
        rname = ""
    by_cc.setdefault(cc, {}).setdefault(rname, set()).add(city)

(out / "cities").mkdir(parents=True, exist_ok=True)
for old in (out / "cities").glob("*.json"):
    old.unlink()
total = 0
for cc, regs in by_cc.items():
    # безымянная область («Другие») идёт последней
    # область, названная так же, как город внутри неё (Ташкент, Москва), помечается «(город)», чтобы не путать с Ташкентской областью
    regs = {(r + " (город)" if r in v else r): v for r, v in regs.items()}
    data = [[r, sorted(v, key=str.casefold)] for r, v in sorted(regs.items(), key=lambda kv: (kv[0] == "", kv[0].casefold()))]
    total += sum(len(v) for _, v in data)
    (out / "cities" / f"{cc}.json").write_text(json.dumps({"r": data}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
(out / "countries.json").write_text(json.dumps(countries, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
print(f"стран: {len(countries)}, со списком городов: {len(by_cc)}, городов: {total}, названий по-русски: {len(best)}")
