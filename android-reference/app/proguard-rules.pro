# Yadin R8 / ProGuard optimization rules (release builds)

# Preserve readable stack traces
-keepattributes LineNumberTable,SourceFile

# Keep Room database, generated implementations, and entities
-keep class * extends androidx.room.RoomDatabase
-keep @androidx.room.Entity class *
-keepclassmembers @androidx.room.Entity class * {
    <fields>;
    <init>(...);
}

# Keep Kotlin Coroutines & Flow internals
-keepnames class kotlinx.coroutines.internal.MainDispatcherFactory {}
-keepnames class kotlinx.coroutines.CoroutineExceptionHandler {}
-keepclassmembers class kotlinx.coroutines.** {
    volatile <fields>;
}

# Keep Credential Manager / Google ID classes
-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }

# Keep BuildConfig fields used by runtime version/seed guards
-keep class com.manidigit.yadin.BuildConfig { *; }
