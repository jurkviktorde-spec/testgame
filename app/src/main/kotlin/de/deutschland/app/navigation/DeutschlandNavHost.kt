package de.deutschland.app.navigation

import androidx.compose.runtime.Composable
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import de.deutschland.app.AppContainer
import de.deutschland.feature.campaign.CityCardScreen
import de.deutschland.feature.campaign.CityCardViewModel
import de.deutschland.feature.campaign.CitySelectionScreen
import de.deutschland.feature.campaign.CitySelectionViewModel
import de.deutschland.feature.game.GameScreen
import de.deutschland.feature.game.GameViewModel
import de.deutschland.feature.mainmenu.AboutScreen
import de.deutschland.feature.mainmenu.MainMenuScreen
import de.deutschland.feature.mainmenu.MainMenuViewModel
import de.deutschland.feature.sandbox.SandboxScreen
import de.deutschland.feature.sandbox.SandboxViewModel
import de.deutschland.feature.settings.SettingsScreen
import de.deutschland.feature.settings.SettingsViewModel
import kotlinx.serialization.Serializable

@Serializable data object MainMenuRoute
@Serializable data object AboutRoute
@Serializable data object SettingsRoute
@Serializable data object CitySelectionRoute
@Serializable data class CityCardRoute(val ags: String)
@Serializable data object GameRoute
@Serializable data object SandboxRoute

@Composable
fun DeutschlandNavHost(container: AppContainer, navController: NavHostController = rememberNavController()) {
    NavHost(navController, startDestination = MainMenuRoute) {
        composable<MainMenuRoute> {
            val vm: MainMenuViewModel = viewModel(factory = viewModelFactory {
                initializer { MainMenuViewModel(container.campaigns, container.preferences, container.sessions) }
            })
            MainMenuScreen(
                viewModel = vm,
                onCampaignOpened = { navController.navigate(GameRoute) { launchSingleTop = true } },
                onNewCampaign = { navController.navigate(CitySelectionRoute) },
                onSettings = { navController.navigate(SettingsRoute) },
                onAbout = { navController.navigate(AboutRoute) },
            )
        }
        composable<AboutRoute> { AboutScreen(onBack = { navController.popBackStack() }) }
        composable<SettingsRoute> {
            val vm: SettingsViewModel = viewModel(factory = viewModelFactory { initializer { SettingsViewModel(container.preferences) } })
            SettingsScreen(vm, onBack = { navController.popBackStack() })
        }
        composable<CitySelectionRoute> {
            val vm: CitySelectionViewModel = viewModel(factory = viewModelFactory { initializer { CitySelectionViewModel(container.reference) } })
            CitySelectionScreen(vm, onBack = { navController.popBackStack() }, onCitySelected = { navController.navigate(CityCardRoute(it)) })
        }
        composable<CityCardRoute> { entry ->
            val ags = entry.toRoute<CityCardRoute>().ags
            val vm: CityCardViewModel = viewModel(factory = viewModelFactory {
                initializer { CityCardViewModel(ags, container.reference, container.campaigns, container.sessions) }
            })
            CityCardScreen(
                vm,
                onBack = { navController.popBackStack() },
                onStarted = {
                    navController.navigate(GameRoute) {
                        popUpTo(MainMenuRoute)
                        launchSingleTop = true
                    }
                },
            )
        }
        composable<GameRoute> {
            val vm: GameViewModel = viewModel(factory = viewModelFactory { initializer { GameViewModel(container.sessions) } })
            GameScreen(
                vm,
                onOpenSandbox = { navController.navigate(SandboxRoute) },
                onExitToMenu = { navController.popBackStack(MainMenuRoute, inclusive = false) },
            )
        }
        composable<SandboxRoute> {
            val vm: SandboxViewModel = viewModel(factory = viewModelFactory { initializer { SandboxViewModel(container.sessions) } })
            SandboxScreen(vm, onBack = { navController.popBackStack() })
        }
    }

}
