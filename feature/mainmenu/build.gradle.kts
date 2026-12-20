plugins {
    alias(libs.plugins.deutschland.android.feature)
}

android {
    namespace = "de.deutschland.feature.mainmenu"
}

dependencies {
    implementation(project(":data:game"))
}
