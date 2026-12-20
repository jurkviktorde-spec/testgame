package de.deutschland.app

import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * End-to-end smoke test of stage 1 on the JVM (Robolectric): launch → new campaign → pick a city →
 * city card → start → game screen with live simulation → change speed → save and exit → continue.
 * Exercises Room, DataStore, the save store, the simulation engine and navigation together.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
// Galaxy A36 5G class screen: 1080×2340 px ≈ 411×891 dp.
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
class AppSmokeTest {

    @get:Rule
    val compose = createAndroidComposeRule<MainActivity>()

    private val timeout = 20_000L

    /** Screenshots of each step for review (build/screenshots), rendered with Robolectric native graphics. */
    private fun snap(name: String) {
        compose.waitForIdle()
        val dir = File("build/screenshots").apply { mkdirs() }
        File(dir, "$name.png").outputStream().use {
            compose.onRoot().captureToImage().asAndroidBitmap().compress(Bitmap.CompressFormat.PNG, 100, it)
        }
    }

    @Test
    fun fullStage1Flow() {
        compose.waitUntilAtLeastOneExists(hasText("Новая кампания"), timeout)
        snap("01_main_menu")
        compose.onNodeWithText("Новая кампания").performClick()

        compose.waitUntilAtLeastOneExists(hasText("Поиск города или земли"), timeout)
        compose.onNodeWithText("Поиск города или земли").performTextInput("Weimar")
        compose.waitUntilAtLeastOneExists(hasText("Thüringen · Средний город (Mittelstadt)"), timeout)
        snap("02_city_selection")
        compose.onNodeWithText("Thüringen · Средний город (Mittelstadt)").performClick()

        compose.waitUntilAtLeastOneExists(hasText("Муниципальный бюджет (в месяц)"), timeout)
        snap("03_city_card")
        compose.onNodeWithText("Начать кампанию бургомистром").performScrollTo().performClick()

        // Game shell: city name in the top bar and the bottom navigation.
        compose.waitUntilAtLeastOneExists(hasText("Бургомистр · Игрок"), timeout)
        compose.onNodeWithText("01.01.2025").assertExists()
        // The map is the default tab; MapLibre's native renderer is not available on the JVM, so the
        // map degrades to an explanatory message instead of crashing.
        compose.waitUntilAtLeastOneExists(hasText("Картографический движок недоступен на этом устройстве"), timeout)
        compose.onNodeWithText("Обзор").performClick()

        // Run the simulation at 10x until the first month is over.
        compose.onNodeWithText("10x").performClick()
        compose.waitUntilAtLeastOneExists(hasText("01.02.2025"), timeout * 3)
        compose.onNodeWithText("❚❚").performClick()
        snap("04_game_overview")

        compose.onNodeWithText("Экономика").performClick()
        compose.waitUntilAtLeastOneExists(hasText("Gewerbesteuer"), timeout)
        snap("05_game_economy")

        compose.onNodeWithText("Управление").performClick()
        snap("06_game_management")
        compose.onNodeWithText("Песочница").performScrollTo().performClick()
        compose.waitUntilAtLeastOneExists(hasText("Бесконечные деньги"), timeout)
        snap("07_sandbox")
        compose.onNodeWithText("← К игре").performClick()

        compose.onNodeWithText("Сохранить и выйти в меню").performScrollTo().performClick()
        compose.waitUntilAtLeastOneExists(hasText("Продолжить: Weimar · TH"), timeout)
        compose.onNodeWithText("Сохранённые кампании").assertExists()
        snap("08_menu_with_save")

        // Resume from the save written on exit.
        compose.onNodeWithText("Продолжить: Weimar · TH").performClick()
        compose.waitUntilAtLeastOneExists(hasText("Бургомистр · Игрок"), timeout)
    }
}
