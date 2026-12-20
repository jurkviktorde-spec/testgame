plugins {
    alias(libs.plugins.deutschland.jvm.library)
}

dependencies {
    api(project(":simulation:engine"))
}
