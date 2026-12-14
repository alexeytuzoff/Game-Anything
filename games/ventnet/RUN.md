# Воздушный контур / Airway Circuit (`games/ventnet`)

> **RU:** Учебная модель — не для проектирования или безопасностной проверки.  
> **EN:** Educational model — not for engineering design or safety verification.

Автономная браузерная обучающая игра по базовым принципам вентиляционных сетей шахт (Урок №1, 6–8 мин, 4 режима: деление потока в параллельных ветвях, короткое замыкание через шлюз `B4`, рабочая точка вентилятора `F0` и цена дросселирования, удержание смены при возмущении сопротивления `ΔR_dist`).

Все расчёты выполнены в единицах **СИ** (`м³/с`, `Па`, `Н·с²/м⁸`, `кВт`) по стационарной несжимаемой модели Аткинсона; $P_{\text{air}}$ обозначается как **«Мощность струи»** (`Air power`, без учёта КПД вентилятора $\eta$). Внешние CDN не используются — шрифт **IBM Plex Mono** (кириллица + латиница, лицензия SIL OFL 1.1) встроен локально в `game/assets/fonts/`.

---

## 1. Локальный запуск (`ga serve`)

Запуск локального HTTP-сервера для игры на русском или английском языке (язык также можно переключать кнопкой `RU`/`EN` на лету без сброса смены или параметром `?lang=ru|en`):

```bash
# Русский интерфейс (по умолчанию)
node harness/cli/ga.mjs serve games/ventnet --lang ru

# English interface
node harness/cli/ga.mjs serve games/ventnet --lang en
```

Для запуска исходной папки без замороженной сборки можно добавить `--raw`:

```bash
node harness/cli/ga.mjs serve games/ventnet --raw --lang ru
```

---

## 2. Локальное превью в GameHub (`ga publish --preview` + `ga hub`)

Чтобы просмотреть игру в локальном каталоге GameHub без изменения общего `gamehub/catalog.config.json`:

```bash
# 1. Зарегистрировать локальное превью в отдельном файле реестра (в qa/, не коммитить)
node harness/cli/ga.mjs publish games/ventnet --preview --registry games/ventnet/qa/preview-registry.json

# 2. Запустить локальный GameHub с этим preview-реестром
node harness/cli/ga.mjs hub --preview-registry games/ventnet/qa/preview-registry.json
```

---

## 3. Публикация как чистой статики (GitHub Pages / Vercel / `iframe`)

Каталог `games/ventnet/game/` полностью автономен и не делает ни одного запроса к внешним CDN, шрифтам или API:

- **GitHub Pages / Vercel / любой статический хостинг:** опубликуйте содержимое `games/ventnet/game/` как корневую папку сайта (точка входа — `index.html`).
- **Встраивание в LMS / курс через `<iframe>`:**

```html
<iframe
  src="https://<your-static-host>/ventnet/index.html?lang=ru"
  title="Воздушный контур — учебная вентиляционная сеть"
  width="1280"
  height="800"
  style="border: 0; max-width: 100%;"
></iframe>
```

Поддерживаемые query-параметры: `?lang=ru|en`, `?seed=<целое число>`.

---

## 4. Офлайн-раздатка для студентов (`ga export --format html` и `--format zip`)

Для раздачи студентам без доступа к интернету и веб-серверу используйте штатный `ga export` (требуются Chromium, `LICENSE` и маршрут проверки `qa/offline-route.json`; для ZIP также требуются системные утилиты `zip` и `unzip`).

> **Важно:** собранные офлайн-файлы и отчёты в `games/ventnet/qa/` предназначены для локальной проверки и раздачи — не добавляйте их в Git.

### Один самодостаточный HTML-файл (`--format html`)

Все скрипты, стили, JSON-локали и локальные шрифты `IBM Plex Mono` встраиваются в один `.html` файл, который открывается двойным кликом в любом современном браузере полностью офлайн:

```bash
node harness/cli/ga.mjs export games/ventnet \
  --format html \
  --out games/ventnet/qa/ventnet-offline.html \
  --evidence-dir games/ventnet/qa/export-html
```

### Офлайн ZIP-архив (`--format zip`)

Самодостаточный архив со всеми файлами игры, `LICENSE`, `THIRD_PARTY_NOTICES.md` и проверкой работы через локальный файловый запуск:

```bash
node harness/cli/ga.mjs export games/ventnet \
  --format zip \
  --out games/ventnet/qa/ventnet-offline.zip \
  --evidence-dir games/ventnet/qa/export-zip
```

Квитанция проверки сохраняется рядом с отчётами как `<output filename>.receipt.json` внутри `--evidence-dir`.

Если `games/ventnet/qa/offline-route.json` отсутствует после свежего клонирования (каталог `qa/` исключён в `.gitignore`), создайте его со следующим маршрутом проверки:

```json
{
  "version": 1,
  "seed": 1,
  "start": [{ "kind": "click", "target": "#startBtn" }],
  "first": [{ "kind": "click", "target": "[data-ga-action=\"reg-w1-down\"]" }],
  "firstState": { "source": "state", "path": ["turn"], "equals": 1 },
  "finish": [
    { "kind": "click", "target": "#commitBtn" },
    { "kind": "click", "target": "#commitBtn" },
    { "kind": "click", "target": "#commitBtn" },
    { "kind": "click", "target": "#commitBtn" },
    { "kind": "click", "target": "#commitBtn" },
    { "kind": "click", "target": "#commitBtn" },
    { "kind": "click", "target": "#commitBtn" }
  ],
  "restart": [{ "kind": "click", "target": "#againBtn" }],
  "afterRestart": [],
  "result": { "target": "#resTitle", "text": "Смена сорвана" },
  "locales": {
    "en": { "result": { "target": "#resTitle", "text": "Shift Failed" } }
  }
}
```

---

## 5. Проверка, верификация и Agent API

```bash
# Проверка спецификаций, манифеста, плейтеста и арта
node harness/cli/ga.mjs spec-check games/ventnet --lint
node harness/cli/ga.mjs validate games/ventnet
node harness/cli/ga.mjs playtest games/ventnet
node harness/cli/ga.mjs art-check games/ventnet

# Доверие к локальной политике и полная верификация
node harness/cli/ga.mjs trust games/ventnet
node harness/cli/ga.mjs verify games/ventnet --details

# Сравнение политик на held-out сидах (сложности 1, 2, 3)
node harness/cli/ga.mjs arena games/ventnet --split heldout --n 48 --difficulty 1 --policies informed,random
node harness/cli/ga.mjs arena games/ventnet --split heldout --n 48 --difficulty 2 --policies informed,random
node harness/cli/ga.mjs arena games/ventnet --split heldout --n 48 --difficulty 3 --policies informed,random
```
