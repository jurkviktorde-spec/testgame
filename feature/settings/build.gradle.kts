plugins {
    alias(libs.plugins.deutschland.android.feature)
}

android {
    namespace = "de.deutschland.feature.settings"
}

dependencies {
    implementation(project(":data:game"))
}
