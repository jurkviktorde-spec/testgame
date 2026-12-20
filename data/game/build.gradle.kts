plugins {
    alias(libs.plugins.deutschland.android.library)
}

android {
    namespace = "de.deutschland.data.game"
}

dependencies {
    api(project(":core:common"))
    api(project(":core:database"))
    api(project(":core:datastore"))
    api(project(":core:save"))
    api(project(":data:reference"))
    api(project(":simulation:world"))
}
