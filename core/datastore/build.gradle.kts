plugins {
    alias(libs.plugins.deutschland.android.library)
}

android {
    namespace = "de.deutschland.core.datastore"
}

dependencies {
    api(libs.androidx.datastore.preferences)
}
