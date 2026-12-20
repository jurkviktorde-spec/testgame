package de.deutschland.feature.campaign

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.deutschland.data.reference.MunicipalityReference
import de.deutschland.data.reference.ReferenceDataRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.stateIn

data class CitySelectionState(
    val loading: Boolean = true,
    val query: String = "",
    val stateFilter: String? = null,
    val states: List<Pair<String, String>> = emptyList(),
    val cities: List<MunicipalityReference> = emptyList(),
    val error: String? = null,
)

class CitySelectionViewModel(reference: ReferenceDataRepository) : ViewModel() {
    private val query = MutableStateFlow("")
    private val stateFilter = MutableStateFlow<String?>(null)

    private val data = flow { emit(runCatching { reference.load() }) }

    val state: StateFlow<CitySelectionState> = combine(data, query, stateFilter) { result, q, filter ->
        result.fold(
            onSuccess = { ref ->
                val needle = q.trim().lowercase()
                CitySelectionState(
                    loading = false,
                    query = q,
                    stateFilter = filter,
                    states = ref.states.map { it.code to it.name },
                    cities = ref.municipalities
                        .filter { filter == null || it.state.code == filter }
                        .filter { needle.isEmpty() || it.name.lowercase().contains(needle) || it.state.name.lowercase().contains(needle) },
                )
            },
            onFailure = { CitySelectionState(loading = false, error = "Не удалось загрузить справочные данные: ${it.message}") },
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), CitySelectionState())

    fun setQuery(value: String) {
        query.value = value
    }

    fun setStateFilter(code: String?) {
        stateFilter.value = code
    }
}
