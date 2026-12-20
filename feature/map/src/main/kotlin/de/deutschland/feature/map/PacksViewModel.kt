package de.deutschland.feature.map

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.deutschland.core.common.Outcome
import de.deutschland.core.geography.InstalledPack
import de.deutschland.core.geography.PackSelection
import de.deutschland.data.geography.GeoPackRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.InputStream

data class PackItem(val pack: InstalledPack, val active: Boolean)

class PacksViewModel(private val repository: GeoPackRepository) : ViewModel() {
    val packs: StateFlow<List<PackItem>> = repository.packs.map { list ->
        val active = PackSelection.activePacks(list).map { it.manifest.id }.toSet()
        list.map { PackItem(it, it.manifest.id in active) }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private val _busy = MutableStateFlow<String?>(null)
    val busy = _busy.asStateFlow()

    private val _message = MutableStateFlow<String?>(null)
    val message = _message.asStateFlow()

    fun import(open: () -> InputStream) {
        if (_busy.value != null) return
        _busy.value = "Установка и проверка пакета…"
        viewModelScope.launch {
            _message.value = when (val r = repository.importArchive(open)) {
                is Outcome.Success -> "Установлен пакет «${r.value.name}» (версия ${r.value.version})"
                is Outcome.Failure -> "Пакет не установлен: ${r.error.message}"
            }
            _busy.value = null
        }
    }

    fun verify() {
        if (_busy.value != null) return
        _busy.value = "Проверка контрольных сумм…"
        viewModelScope.launch {
            val result = repository.verifyAll()
            val broken = result.count { it.status != de.deutschland.core.geography.PackStatus.OK }
            _message.value = if (broken == 0) "Все пакеты в порядке" else "Повреждено пакетов: $broken"
            _busy.value = null
        }
    }

    fun delete(id: String) {
        viewModelScope.launch { repository.delete(id) }
    }

    fun consumeMessage() {
        _message.value = null
    }
}
