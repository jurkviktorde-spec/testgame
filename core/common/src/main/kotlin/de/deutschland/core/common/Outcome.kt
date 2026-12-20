package de.deutschland.core.common

/** Result type for operations that can fail in an expected way (I/O, corrupted data, validation). */
sealed interface Outcome<out T> {
    data class Success<T>(val value: T) : Outcome<T>
    data class Failure(val error: GameError) : Outcome<Nothing>
}

sealed class GameError(open val message: String, open val cause: Throwable? = null) {
    data class Io(override val message: String, override val cause: Throwable? = null) : GameError(message, cause)
    data class Corrupted(override val message: String) : GameError(message)
    data class NotFound(override val message: String) : GameError(message)
    data class Validation(override val message: String) : GameError(message)
    data class Incompatible(override val message: String) : GameError(message)
}

inline fun <T, R> Outcome<T>.map(transform: (T) -> R): Outcome<R> = when (this) {
    is Outcome.Success -> Outcome.Success(transform(value))
    is Outcome.Failure -> this
}

fun <T> Outcome<T>.getOrNull(): T? = (this as? Outcome.Success)?.value
