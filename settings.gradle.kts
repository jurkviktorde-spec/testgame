pluginManagement {
    includeBuild("build-logic")
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        // Google-hosted mirror of Maven Central (more reliable than repo.maven.apache.org under rate limits).
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        // Google-hosted mirror of Maven Central (more reliable than repo.maven.apache.org under rate limits).
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
    }
}

rootProject.name = "Deutschland"

include(":app")

include(":core:common")
include(":core:ui")
include(":core:database")
include(":core:datastore")
include(":core:save")
include(":core:geography")
include(":core:map")

include(":simulation:engine")
include(":simulation:population")
include(":simulation:economy")
include(":simulation:world")

include(":data:reference")
include(":data:game")
include(":data:geography")

include(":feature:mainmenu")
include(":feature:campaign")
include(":feature:game")
include(":feature:settings")
include(":feature:sandbox")
include(":feature:map")
