# Полка · Polka

Android-приложение, чтобы закидывать книги и заставки на **Xteink X4 / X4 Pro** по Wi-Fi — без проводов, браузера и IP-адресов. Работает с прошивками [CrossPoint](https://github.com/crosspoint-reader/crosspoint-reader) и [inkMOD](https://github.com/alpzoloto-sudo/inkmod).

**Сайт:** https://pinchedmon.github.io/polka/ · **Скачать:** [Polka.apk](../../releases/latest/download/Polka.apk)

*English version below.*

## Веб-клиент

Открой [Полку в браузере](https://pinchedmon.github.io/polka/), включи **File Transfer** на читалке и введи адрес с её экрана. Оба устройства должны быть в одной Wi-Fi сети. Выбери папку, добавь файлы и нажми «Отправить».

Доступны очередь с прогрессом, остановка передачи, просмотр и создание папок. Файлы передаются напрямую на читалку; существующие файлы не заменяются. Книги передаются без конвертации. В редакторе заставок можно кадрировать изображение, менять масштаб и размер, поворачивать, выбирать цвет полей и видеть результат в оттенках серого. Готовый 24-битный BMP можно скачать, добавить в `/sleep` или закрепить как `/sleep.bmp`. По умолчанию используется размер X4: 480×800.

Интерфейс идёт по шагам: подключение (короткая инструкция и адрес; последний адрес подключается сам) → выбор действия (книги, шрифт, заставка) → инструмент. Навигация через `#books`, `#fonts`, `#wallpaper`.

**Шрифты** (CrossPoint 2.0+): подборка из 8 кириллических шрифтов из [crosspoint-fonts](https://github.com/crosspoint-reader/crosspoint-fonts) лежит в `docs/fonts/` — файлы релизов GitHub отдаются без CORS, поэтому браузер берёт их с того же сайта и заливает через `/api/fonts/upload`, после чего шрифт сразу включается. Обновить подборку: `python3 tools/sync-fonts.py` (сверяет CRC32 из `fonts.json`). Там же настройки текста из `/api/settings` и загрузка своего `.ttf`/`.otf`/`.cpfont`.

Для HTTPS → локальный HTTP используй актуальный Chrome с разрешением на локальную сеть и прошивку CrossPoint с CORS. Если браузер или прошивка блокирует запросы, открой встроенный интерфейс читалки. Прежняя страница Android-приложения сохранена в [android.html](https://pinchedmon.github.io/polka/android.html).

Исходники веб-клиента находятся в `docs/`; сборка и зависимости не нужны. GitHub Pages публикует эту папку. Проверки: `node --test tests/*.test.mjs` (Node.js 20+).

## Что умеет

- **Сама находит читалку** в сети (UDP-поиск прошивки, последний адрес, `crosspoint.local`, хотспот читалки). Не нашла — нажми на нарисованную читалку или введи IP вручную.
- **Книги в один тап**: EPUB, FB2, TXT, PDF — что угодно. Можно выбрать заранее — улетят, как только X4 появится.
- **«Поделиться → На X4»** из Telegram, браузера, «Файлов» и любого другого приложения.
- **Полка на карте**: папки, «кидать сюда», создание и удаление.
- **Заставки**: любая картинка → BMP 480×800 в `/sleep`. Редактор кадра (щипок, перетаскивание, поворот, белые/чёрные поля), превью в оттенках серого — как на e-ink. «Поставить» закрепляет одну картинку (`/sleep.bmp`), остальные меняются случайно. Режим «Своя картинка» на читалке включается сам.
- Языки: English, Русский, Українська, Deutsch, Español. Светлая и тёмная тема.

## Установка

1. Скачай [Polka.apk](../../releases/latest/download/Polka.apk) на телефон (Android 8+).
2. Открой файл и разреши установку из этого источника.
3. На X4: **File Transfer** → подключи к той же Wi-Fi, что и телефон (или подключи телефон к хотспоту читалки `CrossPoint-Reader`).
4. Открой Полку — читалка найдётся сама.

Нужна прошивка CrossPoint или inkMOD: у заводской прошивки Xteink нет API передачи файлов.

## Сборка

```sh
./gradlew assembleRelease   # app/build/outputs/apk/release/app-release.apk
```

Без своего ключа (`~/.android/polka-keystore.properties`) release-сборка подписывается debug-ключом.

## Поддержать проект

Если Полка сэкономила тебе пару вечеров с проводами — можно [поддержать автора](https://new.donatepay.ru/donate/1536180). Спасибо!

---

## English

An Android app to send books and sleep screens to the **Xteink X4 / X4 Pro** over Wi-Fi — no cables, no browser, no IP addresses. Works with [CrossPoint](https://github.com/crosspoint-reader/crosspoint-reader) and [inkMOD](https://github.com/alpzoloto-sudo/inkmod) firmware.

- **Finds the reader by itself** (firmware UDP discovery, last address, `crosspoint.local`, the reader's hotspot). If not — tap the drawn reader or type the IP.
- **Books in one tap**: EPUB, FB2, TXT, PDF — anything. Queue them while offline; they fly when the X4 shows up.
- **Share → «To X4»** from Telegram, a browser, Files or any app.
- **Shelf**: browse folders on the card, pick the target folder, create and delete.
- **Sleep screens**: any picture → 480×800 BMP in `/sleep`, with a framing editor (pinch, drag, rotate, white/black margins) and a grayscale preview. «Set» pins one picture (`/sleep.bmp`); the rest rotate randomly. Custom sleep mode is switched on automatically.
- Languages: English, Русский, Українська, Deutsch, Español. Light and dark theme.

**Install:** download [Polka.apk](../../releases/latest/download/Polka.apk), open it on the phone (Android 8+). On the X4 open **File Transfer** and join the same Wi-Fi. Stock Xteink firmware is not supported — it has no file transfer API.

**Support:** if Polka saved you some cable time, you can [support the author](https://new.donatepay.ru/donate/1536180).

License: GPL-3.0.
