# Deutschland — Grand Strategy Simulator (Android)

Офлайн-стратегия о современной Германии на Kotlin + Jetpack Compose.

- Архитектура, библиотеки, формат геоданных, план и риски: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Отчёт по этапу 1: [docs/STAGE1_REPORT.md](docs/STAGE1_REPORT.md)

## Сборка
Требуется JDK 21 и Android SDK с платформой `android-37.1`.

```bash
./gradlew test                 # юнит-тесты + сквозной UI-тест (Robolectric)
./gradlew assembleDebug        # app/build/outputs/apk/debug/app-debug.apk
./gradlew assembleRelease      # R8, подписан debug-ключом для локальной установки
```

Данные: Destatis (dl-de/by-2-0), © участники OpenStreetMap (ODbL) — с этапа 2.
