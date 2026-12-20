plugins {
    alias(libs.plugins.deutschland.jvm.library)
    alias(libs.plugins.kotlin.serialization)
}

dependencies {
    api(project(":core:common"))
    api(libs.kotlinx.serialization.json)
    api(libs.kotlinx.coroutines.core)
}
