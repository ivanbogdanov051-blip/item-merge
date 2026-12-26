# Merge Quest: правила для сессий ИИ

- Единственный исходник — `index.html`. `arena/index.html` и `arena/three.min.js` создаёт `npm run build`; руками их не править.
- Одна игра на двух площадках. GitHub Pages: `localStorage` + PeerJS. IU Arena: `IUArena.storage` + комната IU + `iu.Peer`. Всё различие — в блоке `platform` вверху скрипта и в ветках `if (iu)` сетевого блока. Правила, графика и награды общие, упрощать их для Arena нельзя.
- Сайт Pages и его внешние скрипты не менять ради Arena: сборщик сам убирает CDN, PeerJS, manifest и значки.
- Слушатели на странице вешать через `onWin` / `onDoc`, хранить данные через `store`, менять мир через `goToWorld`. В Arena игра запускается заново на той же странице, без `location.reload()`.
- Не добавлять `alert/confirm/prompt`, `onclick="…"` в HTML, `fetch`, внешние файлы: сборщик это отклонит.
- Большие и частые сообщения идут через `makeLink` (около 20 пакетов в секунду на игрока). Новый периодический тип сообщения добавить в `LATEST`.
- Порядок выпуска: сверить https://iuarena.org/students/studio/guide/v1/ru.md → изменить `index.html` → `npm run release:check` → коммит (хук пересоберёт `arena/`) → push в `main` → сверить SHA с `git ls-remote origin refs/heads/main`.
- `tests/iu-mock.mjs` — локальная имитация IU по гайду, а не настоящий сервис.
- Правила считают сами игроки (ведущий комнаты). Монеты и победы сервером не проверяются; рейтингов и обмена между аккаунтами нет.
