# Локальная громкость участника

ID: `voice.participant_volume_local`

Описание: Общее семейство триггеров локальной громкости участника для текущего пользователя: слайдер 0–200 шагом 1 с точным процентом, явные кнопки «Приглушить для меня»/«Вернуть звук» и «Сбросить 100%», локальное пояснение, что изменение влияет только на то, как этому участнику слышит текущий пользователь на этом устройстве, и никакого деструктивного или удалённого управления. Один и тот же компонент обслуживает карточку участника голосового канала и поповер профиля участника; представление громкости при синхронизации помечает каждую отрисованную строку неизменяемым токеном цели \(id участника, аккаунт, область владельца, ревизия\), обе поверхности передают именно эту отрисованную строку, а токен передаётся напрямую в защищённый допуск пакета-1, не пересоздаваясь при вызове действия; панель участников захватывает отрисованную строку при открытии профиля, а карточки голосовой комнаты ключуются по аккаунту, поэтому повторное использование идентификатора сеанса перемонтирует карточку вместо сохранения устаревших элементов управления; устаревшая, вышедшая, заменённая или чужая по эпохе строка отклоняется при допуске, а управление никогда не применяется к другому аккаунту.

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

- cmp.flutter.participant\_volume\_controls: [clients/flutter/lib/src/screens/workspace\_ui/member\_profile\_popover/build\_popover/profile\_content/column/voice\_level.dart](../../../../clients/flutter/lib/src/screens/workspace_ui/member_profile_popover/build_popover/profile_content/column/voice_level.dart), [clients/flutter/lib/src/widgets/participant\_volume/personal.dart](../../../../clients/flutter/lib/src/widgets/participant_volume/personal.dart)
- cmp.web.participant\_volume\_controls: [clients/web/src/voice/participant\_volume/ParticipantVolumeControls.vue](../../../../clients/web/src/voice/participant_volume/ParticipantVolumeControls.vue), [clients/web/src/voice/participant\_volume/surface\_actions.ts](../../../../clients/web/src/voice/participant_volume/surface_actions.ts), [clients/web/src/voice/participant\_volume/view.ts](../../../../clients/web/src/voice/participant_volume/view.ts), [clients/web/src/voice/participant\_volume/controls.ts](../../../../clients/web/src/voice/participant_volume/controls.ts), [clients/web/src/voice/participant\_volume/transfer.cases.ts](../../../../clients/web/src/voice/participant_volume/transfer.cases.ts), [clients/web/src/voice/participant\_volume/document.ts](../../../../clients/web/src/voice/participant_volume/document.ts), [clients/web/src/voice/participant\_volume/preferences.ts](../../../../clients/web/src/voice/participant_volume/preferences.ts), [clients/web/src/voice/participant\_volume/types.ts](../../../../clients/web/src/voice/participant_volume/types.ts)
