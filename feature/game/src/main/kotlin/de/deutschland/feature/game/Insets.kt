package de.deutschland.feature.game

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.statusBars
import androidx.compose.runtime.Composable

internal val WindowInsetsPaddingTop: PaddingValues
    @Composable get() = WindowInsets.statusBars.asPaddingValues()
