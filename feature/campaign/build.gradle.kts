plugins {
    alias(libs.plugins.deutschland.android.feature)
}

android {
    namespace = "de.deutschland.feature.campaign"
}

dependencies {
    implementation(project(":data:game"))
}
