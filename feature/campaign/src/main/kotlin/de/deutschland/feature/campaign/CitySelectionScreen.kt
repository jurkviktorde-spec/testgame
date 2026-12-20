package de.deutschland.feature.campaign

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.deutschland.core.common.formatInt
import de.deutschland.core.ui.components.ProvenanceBadge

@Composable
fun CitySelectionScreen(
    viewModel: CitySelectionViewModel,
    onBack: () -> Unit,
    onCitySelected: (String) -> Unit,
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    Column(Modifier.fillMaxSize().safeDrawingPadding()) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(horizontal = 8.dp)) {
            TextButton(onClick = onBack) { Text("← Назад") }
            Text("Выбор стартового города", style = MaterialTheme.typography.titleLarge)
        }
        OutlinedTextField(
            value = state.query,
            onValueChange = viewModel::setQuery,
            label = { Text("Поиск города или земли") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        )
        LazyRow(
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item {
                FilterChip(selected = state.stateFilter == null, onClick = { viewModel.setStateFilter(null) }, label = { Text("Все земли") })
            }
            items(state.states, key = { it.first }) { (code, name) ->
                FilterChip(
                    selected = state.stateFilter == code,
                    onClick = { viewModel.setStateFilter(if (state.stateFilter == code) null else code) },
                    label = { Text(name) },
                )
            }
        }
        when {
            state.loading -> Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
                CircularProgressIndicator(Modifier.padding(32.dp))
            }
            state.error != null -> Text(state.error!!, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(16.dp))
            else -> LazyColumn(contentPadding = PaddingValues(bottom = 24.dp)) {
                items(state.cities, key = { it.ags }) { city ->
                    Row(
                        Modifier.fillMaxWidth().clickable { onCitySelected(city.ags) }.padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(city.name, style = MaterialTheme.typography.bodyLarge)
                            Text(
                                "${city.state.name} · ${city.sizeClass}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text(city.population.value.formatInt(), style = MaterialTheme.typography.bodyMedium)
                        ProvenanceBadge(city.population.provenance)
                    }
                    HorizontalDivider(Modifier.padding(horizontal = 16.dp))
                }
                if (state.cities.isEmpty()) {
                    item { Text("Ничего не найдено", modifier = Modifier.padding(16.dp)) }
                }
            }
        }
    }
}
