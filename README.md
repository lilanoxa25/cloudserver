# CloudServer

Учебный проект: свой «облачный сервер» на Ubuntu с сайтом, который открывается
из интернета по HTTPS. Всё построено только на бесплатных инструментах, без
банковской карты и без платных подписок.

**Публичный адрес: <https://desktop-32dvd5i.tail26cd8f.ts.net/>**

---

## Что это такое (честно)

Это **не** арендованная виртуальная машина в дата-центре. Это настоящий Ubuntu
Linux, который работает внутри Windows через WSL2, а наружу его публикует
Tailscale Funnel — бесплатный шифрованный туннель.

Почему так: все «настоящие» облака (Oracle Cloud, Google Cloud, AWS, Azure)
требуют привязать банковскую карту даже на бесплатном тарифе. Этот путь не
требует карты вообще.

Что это даёт: те же самые навыки. Ubuntu, SSH, Nginx, конфигурация сервера,
systemd, публикация сайта, HTTPS. Если завтра появится настоящий VPS, всё
переносится за 15 минут — меняется только способ публикации.

Что это не даёт: сайт работает, пока включён ваш компьютер.

---

## Итоговая архитектура

```
Браузер (телефон, чужой ПК, любое устройство в интернете)
   │
   │  HTTPS  (сертификат Tailscale, шифрование)
   ▼
Tailscale Funnel
   │  публичный адрес: desktop-32dvd5i.tail26cd8f.ts.net
   │  шифрованный туннель до вашего ПК
   ▼
Windows
   │  клиент Tailscale слушает 127.0.0.1:80
   ▼
WSL2 → Ubuntu 24.04 LTS
   │  systemd запускает службы
   ▼
Nginx
   │  читает файлы сайта
   ▼
/var/www/cloudserver   ← git clone из GitHub
```

Ключевая мысль: снаружи виден только адрес `*.ts.net`. Ваш домашний IP-адрес,
порты роутера и Windows-файрвол наружу не открываются — соединение
устанавливает сам компьютер, изнутри наружу.

---

## Из чего состоит

| Компонент | Зачем нужен | Где работает |
|---|---|---|
| GitHub-репозиторий | хранит код сайта и историю изменений | github.com/lilanoxa25/cloudserver |
| WSL2 | запускает настоящий Linux внутри Windows | Windows |
| Ubuntu 24.04 LTS | операционная система «сервера» | WSL2 |
| systemd | автозапуск и перезапуск служб | Ubuntu |
| Nginx | отдаёт файлы сайта, отвечает на `/health` | Ubuntu |
| OpenSSH | вход на сервер по ключу, без пароля | Ubuntu |
| Tailscale + Funnel | публичный HTTPS-адрес без карты и роутера | Windows |
| Планировщик Windows | держит WSL включённым после перезагрузки | Windows |

---

## Как всё было сделано (по шагам)

Ниже — реальная последовательность, а не теория.

### Шаг 1. Сайт

Статический сайт из трёх частей:

```
CloudServer/
├── index.html      разметка страницы
├── css/style.css   оформление
├── js/app.js       интерактив: темы, окно, проверка запросов
├── favicon.ico     иконка (3 размера в одном файле)
├── health          проверка доступности
├── .gitignore      что не попадает в Git
└── README.md       этот файл
```

Файл `health` содержит:

```json
{"status":"ok","service":"cloudserver"}
```

### Шаг 2. Git и GitHub

- установлен Git для Windows;
- создан репозиторий <https://github.com/lilanoxa25/cloudserver> (публичный);
- ветка переименована `master` → `main`;
- первый коммит и `git push -u origin main`;
- вход в GitHub — через Git Credential Manager, по HTTPS. Токены и пароли
  нигде в проекте не хранятся.

Проверить состояние:

```powershell
git status
git log --oneline
```

### Шаг 3. Ubuntu в WSL2

Установка (в PowerShell **от администратора**):

```powershell
wsl --install --no-distribution
```

После перезагрузки:

```powershell
wsl --install -d Ubuntu-24.04
```

Внутри Ubuntu создан пользователь `ubuntu` с правом `sudo`.

Файл `C:\Users\<имя>\.wslconfig` — чтобы виртуальная машина не засыпала:

```ini
[wsl2]
vmIdleTimeout=2147483647
```

Файл `/etc/wsl.conf` внутри Ubuntu — пользователь по умолчанию и systemd:

```ini
[user]
default=ubuntu

[boot]
systemd=true
```

Проверка, что systemd работает:

```powershell
wsl -d Ubuntu-24.04 --exec bash -lc "systemctl is-system-running"
```

### Шаг 4. Пакеты и SSH по ключу

```bash
sudo apt update
sudo apt install -y nginx git openssh-server curl
```

Ключ создаётся внутри Ubuntu, приватная часть остаётся только там:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub >> ~/.ssh/authorized_keys
chmod 700 ~/.ssh
chmod 600 ~/.ssh/authorized_keys
```

Важная деталь: в Ubuntu 24.04 SSH по умолчанию включается через socket-активацию,
и проброс портов WSL её не подхватывает. Поэтому:

```bash
sudo systemctl disable --now ssh.socket
sudo systemctl enable --now ssh
```

Проверка входа с Windows:

```powershell
ssh -i $env:USERPROFILE\.ssh\id_ed25519_wsl ubuntu@localhost "whoami"
```

Должно ответить `ubuntu` — без запроса пароля.

### Шаг 5. Nginx и сайт

Код берётся прямо из GitHub, а не копируется вручную:

```bash
sudo git clone https://github.com/lilanoxa25/cloudserver.git /var/www/cloudserver
```

Конфигурация `/etc/nginx/sites-available/cloudserver`:

```nginx
server {
    listen 80 default_server;
    listen [::]:80 default_server;

    server_name _;

    root /var/www/cloudserver;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }

    # Проверка доступности: всегда 200 и JSON
    location = /health {
        default_type application/json;
        return 200 '{"status":"ok","service":"cloudserver"}';
    }

    # Иконка: не засоряем журнал
    location = /favicon.ico {
        try_files $uri =404;
        access_log off;
    }

    # Служебные файлы Git не отдаём
    location ~ /\.git {
        deny all;
    }
}
```

Подключение и запуск:

```bash
sudo ln -sf /etc/nginx/sites-available/cloudserver /etc/nginx/sites-enabled/cloudserver
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl enable nginx
sudo systemctl restart nginx
```

`sudo nginx -t` обязателен: он проверяет конфигурацию до перезапуска.

### Шаг 6. Автозапуск и устойчивость

Внутри Ubuntu службы `nginx` и `ssh` включены в автозапуск (`systemctl enable`).

Отдельная проблема: WSL2 сам останавливает виртуальную машину после простоя.
Решение — задача в Планировщике Windows:

- имя: `CloudServer-WSL-KeepAlive`;
- триггер: вход пользователя в Windows;
- действие: `powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File C:\Users\<имя>\AppData\Local\CloudServer\keepalive.ps1`.

Скрипт `keepalive.ps1` в цикле держит процесс:

```powershell
while ($true) {
    $proc = Start-Process -FilePath 'wsl.exe' `
        -ArgumentList '-d', 'Ubuntu-24.04', '-u', 'root', '--exec', 'sleep', 'infinity' `
        -WindowStyle Hidden -PassThru
    $proc.WaitForExit()
    Start-Sleep -Seconds 5
}
```

Проверено: после принудительного `wsl --shutdown` сервер поднимается сам за
несколько секунд.

### Шаг 7. Публичный HTTPS

Tailscale установлен на Windows:

```powershell
winget install --id Tailscale.Tailscale -e
```

Вход:

```powershell
tailscale up
```

Funnel включается один раз в панели Tailscale (ссылка выдаётся командой), затем:

```powershell
tailscale funnel --bg 80
```

Результат:

```
https://desktop-32dvd5i.tail26cd8f.ts.net/
|-- proxy http://127.0.0.1:80
```

`--bg` означает «работать в фоне и не зависеть от открытого терминала».

Проверка:

```powershell
tailscale funnel status
```

---

## Как обновить сайт

1. Правите файлы в `C:\Projects\CloudServer`.
2. Коммит и пуш:

```powershell
git add -A
git commit -m "Краткое описание изменения"
git push
```

3. Подтянуть изменения на «сервер»:

```powershell
wsl -d Ubuntu-24.04 --exec bash -lc "sudo git -C /var/www/cloudserver pull --ff-only"
```

Nginx перезапускать не нужно — он читает файлы с диска при каждом запросе.

---

## Интерактив на странице

На сайте есть три вещи, которые показывают сервер в действии.

### 1. Проверка запросов

Блок «Проверка вживую» отправляет настоящие HTTP-запросы к этому же серверу
через `fetch()`:

- `GET /` — главная страница;
- `GET /health` — JSON-проверка;
- `GET /css/style.css` — статика;
- `GET /no-such-page` — честный ответ `404`.

В ответе видно код, время, заголовки (`Server: nginx/1.24.0 (Ubuntu)`,
`Content-Type`, `Content-Length`) и начало тела. Кнопка «Показать ответ целиком»
открывает всплывающее окно с полным ответом и всеми заголовками.

Первый запрос к `/health` выполняется автоматически, когда блок появляется
на экране.

### 2. Смена цветовой темы

Кнопка в шапке переключает четыре акцента: голубой, фиолетовый, изумрудный,
янтарный. Тема применяется через CSS-переменные (`--accent`, `--accent-2`) и
запоминается в `localStorage`.

### 3. Всплывающее окно

Карточки технологий открываются по клику (или Enter / пробел) и показывают
подробности и команду для проверки. Окно закрывается по `Esc`, клику по фону
или крестику; фокус возвращается на элемент, с которого открыли.

Всё написано на чистом JavaScript без библиотек — файл `js/app.js`.

---

## Как проверить, что всё работает

Локально (на самом компьютере):

```powershell
curl.exe -s -o NUL -w "%{http_code}`n" http://127.0.0.1/
curl.exe -s http://127.0.0.1/health
```

Снаружи (имитация чужого устройства):

```powershell
curl.exe -s -o NUL -w "%{http_code}`n" https://desktop-32dvd5i.tail26cd8f.ts.net/
curl.exe -s https://desktop-32dvd5i.tail26cd8f.ts.net/health
```

Ожидается `200` и `{"status":"ok","service":"cloudserver"}`.

Ещё полезные команды:

```powershell
wsl -l -v                                  # состояние Ubuntu
tailscale status                           # состояние Tailscale
tailscale funnel status                    # публикация
wsl -d Ubuntu-24.04 --exec bash -lc "systemctl is-active nginx ssh"
```

---

## Чек-лист перед выходом из дома

Сайт живёт на вашем компьютере, поэтому:

1. **Компьютер включён и не спит.** Спящий режим останавливает и WSL, и туннель.
2. **Вы вошли в Windows** под своим пользователем. Задача автозапуска срабатывает
   при входе в систему.
3. **Не выключайте компьютер** и не завершайте сеанс Windows.
4. **Ноутбук — на зарядке, крышка открыта** (или настройте «ничего не делать при
   закрытии крышки»).
5. **Интернет подключён.** Если пропадёт Wi-Fi, Tailscale переподключится сам,
   когда сеть вернётся.
6. **Больше ничего делать не нужно.** WSL, Ubuntu, Nginx и Funnel поднимаются
   автоматически.

Проверка «как чужой человек»: откройте адрес на телефоне, **отключив Wi-Fi**
(через мобильный интернет). Если открылось — сайт виден всему интернету.

### Если компьютер всё-таки перезагрузился

Ничего страшного. После входа в Windows:

- задача `CloudServer-WSL-KeepAlive` поднимет WSL;
- systemd внутри Ubuntu запустит Nginx и SSH;
- Tailscale-служба запустится автоматически, Funnel включён постоянно.

Через минуту после входа сайт снова доступен.

---

## Если сайт не открывается

Идите по цепочке снизу вверх — так быстрее всего находится причина.

**1. Ubuntu запущен?**

```powershell
wsl -l -v
```

Если `Stopped`:

```powershell
wsl -d Ubuntu-24.04 --exec bash -lc "echo ok"
```

**2. Nginx отвечает локально?**

```powershell
curl.exe -s -o NUL -w "%{http_code}`n" http://127.0.0.1/health
```

Если не `200`:

```powershell
wsl -d Ubuntu-24.04 --exec bash -lc "sudo systemctl status nginx --no-pager"
wsl -d Ubuntu-24.04 --exec bash -lc "sudo nginx -t"
```

**3. Tailscale подключён?**

```powershell
tailscale status
tailscale funnel status
```

Если Funnel выключен:

```powershell
tailscale funnel --bg 80
```

**4. Ошибка 502** — Nginx жив, но до него не доходит запрос: почти всегда WSL
остановлен (пункт 1).

**5. Ошибка 530** — Tailscale не может достучаться до `127.0.0.1:80`: та же
причина, WSL/Nginx не запущены.

---

## Ограничения (честно)

- Сайт работает, **пока включён ваш компьютер**. Это не круглосуточный хостинг.
- Funnel рассчитан на небольшой трафик. Для учебного проекта — с запасом.
- Публичный адрес принадлежит вашему tailnet. Если удалить устройство из
  Tailscale, адрес перестанет работать.
- Windows Update может перезагрузить компьютер. После этого нужен вход в систему.
- Скорость отдачи ограничена вашим домашним интернет-каналом.

---

## Безопасность

- Приватные SSH-ключи **не** лежат в репозитории и не публикуются.
- Nginx не отдаёт каталог `.git` (правило `deny all`).
- Наружу не открываются порты роутера: соединение инициирует сам компьютер.
- Вход на сервер — по ключу; пароль для SSH не используется.
- Пароли, токены и коды подтверждения никогда не передаются в переписке.

---

## Дальше

- [ ] Настоящий VPS (Oracle / GCP / DigitalOcean) — когда появится карта или
      студенческий статус. Конфигурация Nginx и все навыки уже готовы.
- [ ] Свой домен вместо адреса `*.ts.net`.
- [ ] Автоматическая проверка `/health` по расписанию.
- [ ] Небольшой бэкенд за Nginx (Python или Node.js) — по желанию.

---

## Принципы проекта

- только бесплатные инструменты;
- минимум компонентов — минимум поломок;
- каждый шаг объяснён и проверяем;
- код хранится в Git, а не только на сервере.
