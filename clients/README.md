# Клиенты BOOHTACORD

| Платформа | Раздел | Канонический код | Статус |
| --- | --- | --- | --- |
| Web | [clients/web](web/README.md) | [`clients/web/`](web) | Реализуется и поставляется вместе с сервером |
| Android | [Android guide](../docs/clients/android.md) | [`clients/flutter/lib/`](flutter/lib) + [`clients/flutter/android/`](flutter/android) | Flutter runner есть; физическая приёмка продолжается |
| iOS | [iOS guide](../docs/clients/ios/README.md) | [`clients/flutter/lib/`](flutter/lib) + [`clients/flutter/ios/`](flutter/ios) | Runner собран и установлен на iPhone; функциональная приёмка продолжается |
| Windows | [Установка](../docs/clients/install.md) и [обновление](../docs/clients/desktop-updates.md) | [Flutter](flutter/lib) и [Windows runner](flutter/windows) | На `48e38e1e4` [сборка](../docs/clients/native-builds.md) Windows этого кандидата не проверена. В [каталоге](../deploy/client-updates/catalog.json) для x64 опубликована 1.0.68, r83. Установка обновления и повторный запуск не проверены. |
| macOS | [macOS guide](../docs/clients/macos.md) | [`clients/flutter/lib/`](flutter/lib) + [`clients/flutter/macos/`](flutter/macos) | GitHub workflow для ZIP-релиза; runner и Developer ID signing/notarization требуют настройки |

Платформенные инструкции находятся в `docs/clients`; код native-клиентов общий. Канонические build roots теперь `clients/web/` и `clients/flutter/`; CI, deployment и mobile release checks используют эти пути. iOS и macOS runners находятся в том же Flutter-проекте: `clients/flutter/ios/` и `clients/flutter/macos/`.

Версии и критерии выпуска: [CLIENT_VERSIONING](../docs/clients/versions.md). Детальная карта реализации и непроверенных сценариев Flutter: [flutter-web-parity](../docs/flutter-web-parity.md).

## Каталог эмодзи

Оба клиента используют один набор [Unicode Emoji 18.0](https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt)
по [лицензии Unicode v3](https://www.unicode.org/license.txt). SHA-256 исходника и
результата закреплены в [генераторе](web/artifacts/design-v2/generate-emoji-catalog.py).
Для обновления выберите релиз Unicode, проверьте лицензию и исходную сумму,
сверьте изменения записей и обновите обе суммы вместе с версией. Из корня выполните

```sh
python clients/web/artifacts/design-v2/generate-emoji-catalog.py
python clients/web/artifacts/design-v2/generate-emoji-catalog.py --check
```

Первая команда проверяет вход до записи в Web и Flutter. Опция `--source PATH`
позволяет использовать локальный файл той же версии. Вторая команда и CI работают
без сети, сверяя сериализацию каталога Web и обе копии с утверждённой суммой.
