# QazGost One

Одно приложение со всеми ролями и всеми модулями сайта, один вход. Версия 3.2, Android 5.1 и новее.

- Экраны модулей берутся из `../frontend/src` (псевдоним `@site`). Список модулей — `frontend/src/components/dashRoles.js`, экран модуля — `DashTool.jsx`. Новый модуль на сайте появится в приложении после пересборки.
- Кто какие роли видит: `roleAccess` в `dashRoles.js`, правило общее с сайтом. В приложении администратору добавлена «Компания».
- `src/native.js` — адреса сервера, скачивание, печать, ссылки, голос. `android/…/NativeBridge.java` — то же со стороны телефона.
- `src/routing.js` — адреса и поиск, тесты: `npm test`.
- `public/` — ужатые картинки сайта. Обновить: `python3 scripts/make-public.py` (нужен Pillow).
- Сборка на Windows: `BUILD_QAZGOST_ONE_APK.bat` в корне. Проверка на своём сервере: `VITE_API_HOST=http://localhost:8080 npm run build && npx vite preview`.
- Прежнее приложение (`mobile-all`, 2.8) не тронуто: у нового свой идентификатор `kz.qazgost.one`, они стоят рядом.
