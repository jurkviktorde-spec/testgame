plugins {
    alias(libs.plugins.deutschland.android.feature)
}

android {
    namespace = "de.deutschland.feature.sandbox"
}

dependencies {
    implementation(project(":data:game"))
}
