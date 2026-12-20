plugins {
    alias(libs.plugins.deutschland.android.feature)
}

android {
    namespace = "de.deutschland.feature.map"
}

dependencies {
    implementation(project(":data:game"))
    implementation(project(":data:geography"))
    implementation(project(":core:map"))
}
