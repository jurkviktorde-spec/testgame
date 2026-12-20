plugins {
    alias(libs.plugins.deutschland.jvm.library)
}

dependencies {
    api(project(":simulation:engine"))
    api(project(":simulation:population"))
    api(project(":simulation:economy"))
}
