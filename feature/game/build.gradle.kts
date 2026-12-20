plugins {
    alias(libs.plugins.deutschland.android.feature)
}

android {
    namespace = "de.deutschland.feature.game"
}

dependencies {
    implementation(project(":data:game"))
}
