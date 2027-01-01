# Публикация обращения в поддержку

ID: `product-support-public-github`

Описание: Default product support opens from ?, requires current explicit consent, publishes a new issue and file, appends follow-ups, and returns a repository writer reply to the same pair; legacy clients cannot publish. The visible warning uses generic public-data disclosure without a provider name or repository link.

[← Матрица](../index.md)

## Платформы

| Платформа | Исходники | Релиз | Runtime |
| --- | --- | --- | --- |
| web | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| windows | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| macos | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| android | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| ios | UNKNOWN | UNKNOWN | NOT\_VERIFIED |

## Компоненты

- cmp.backend.support\_attachment\_repair: [backend/internal/support/bridge/repair.go](../../../../backend/internal/support/bridge/repair.go), [backend/internal/support/bridge/receive.go](../../../../backend/internal/support/bridge/receive.go), [backend/internal/support/bridge/publish.go](../../../../backend/internal/support/bridge/publish.go)
- cmp.flutter.support\_consent: [clients/flutter/lib/src/features/workspace/support/consent.dart](../../../../clients/flutter/lib/src/features/workspace/support/consent.dart)
- cmp.web.support\_consent: [clients/web/src/support/SupportPublicationConsent.vue](../../../../clients/web/src/support/SupportPublicationConsent.vue)
