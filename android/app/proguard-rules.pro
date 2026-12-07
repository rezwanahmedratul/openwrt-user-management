# Keep kotlinx.serialization models and generated serializers
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class io.github.rezwanahmedratul.openwrtmanager.domain.**$$serializer { *; }
-keepclassmembers class io.github.rezwanahmedratul.openwrtmanager.domain.** {
    *** Companion;
}
-keepclasseswithmembers class io.github.rezwanahmedratul.openwrtmanager.domain.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# OkHttp optional platform warnings
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**

# Tink Android Keystore
-keepclassmembers class * extends com.google.crypto.tink.shaded.protobuf.GeneratedMessageLite {
    <fields>;
}
