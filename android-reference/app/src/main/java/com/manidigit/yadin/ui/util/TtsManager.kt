package com.manidigit.yadin.ui.util

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Build
import android.speech.tts.TextToSpeech
import android.util.Log
import android.widget.Toast
import com.manidigit.yadin.R
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.atomic.AtomicLong
import kotlin.coroutines.resume

/**
 * Thread-safe singleton for TextToSpeech with native-first Persian (`fa`) support and a
 * disk-cached neural network fallback (`translate_tts?tl=fa`) played via `MediaPlayer` when the
 * device lacks offline Persian TTS voice data. Never falls back to `Locale.US` for Persian.
 */
object TtsManager {

    private const val TAG = "TtsManager"
    private const val FA_CACHE_DIR = "yadin_tts_fa"
    private const val MAX_CHUNK_CHARS = 180
    private const val MAX_CACHE_BYTES = 15L * 1024L * 1024L
    private const val HTTP_TIMEOUT_MS = 7_000
    private const val BROWSER_USER_AGENT =
        "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"

    @Volatile
    private var tts: TextToSpeech? = null

    @Volatile
    private var isInitialized = false

    @Volatile
    private var isInitializing = false

    @Volatile
    private var currentSpeechRate: Float = 1.0f

    private var pendingSpeech: PendingRequest? = null

    private val ttsScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val requestGeneration = AtomicLong(0L)
    private val mediaLock = Any()
    private var activeFetchJob: Job? = null
    private var activeMediaPlayer: MediaPlayer? = null

    private data class PendingRequest(
        val text: String,
        val locale: Locale,
        val isPersian: Boolean,
        val speechRate: Float,
        val isAutoPlay: Boolean,
        val generation: Long,
        val onError: ((String) -> Unit)?
    )

    fun setSpeechRate(rate: Float) {
        val clamped = rate.coerceIn(0.5f, 2.0f)
        currentSpeechRate = clamped
        synchronized(this) {
            try {
                if (isInitialized) {
                    tts?.setSpeechRate(clamped)
                }
            } catch (_: Exception) {
            }
        }
    }

    fun speak(
        context: Context,
        text: String,
        languageCode: String? = null,
        speechRate: Float = currentSpeechRate,
        isAutoPlay: Boolean = false,
        onError: ((String) -> Unit)? = null
    ) {
        if (text.isBlank()) return
        val appContext = context.applicationContext
        val effectiveRate = speechRate.coerceIn(0.5f, 2.0f)
        currentSpeechRate = effectiveRate

        // Auto-detect if languageCode not explicitly given: contains Arabic/Persian Unicode chars
        val hasPersianChars = text.any { ch -> ch in '\u0600'..'\u06FF' || ch in '\uFB50'..'\uFDFF' || ch in '\uFE70'..'\uFEFF' }
        val resolvedCode = languageCode?.lowercase(Locale.ROOT) ?: if (hasPersianChars) "fa" else "es"
        val isPersian = resolvedCode in setOf("fa", "fas", "per") ||
            (resolvedCode.isBlank() && hasPersianChars)

        val locale = when (resolvedCode) {
            "fa", "fas", "per" -> Locale("fa", "IR")
            "es", "spa" -> Locale("es", "ES")
            "en", "eng" -> Locale.US
            else -> if (hasPersianChars) Locale("fa", "IR") else Locale("es", "ES")
        }

        val generation = requestGeneration.incrementAndGet()
        stopMediaFallback()

        synchronized(this) {
            try {
                tts?.stop()
            } catch (_: Exception) {
            }

            if (isInitialized && tts != null) {
                speakInternal(
                    appContext = appContext,
                    text = text,
                    locale = locale,
                    isPersian = isPersian,
                    speechRate = effectiveRate,
                    isAutoPlay = isAutoPlay,
                    generation = generation,
                    onError = onError
                )
                return
            }

            if (isInitializing) {
                // Queue latest request while engine initializes
                pendingSpeech = PendingRequest(
                    text = text,
                    locale = locale,
                    isPersian = isPersian,
                    speechRate = effectiveRate,
                    isAutoPlay = isAutoPlay,
                    generation = generation,
                    onError = onError
                )
                return
            }

            // Initialize TTS engine once
            isInitializing = true
            pendingSpeech = PendingRequest(
                text = text,
                locale = locale,
                isPersian = isPersian,
                speechRate = effectiveRate,
                isAutoPlay = isAutoPlay,
                generation = generation,
                onError = onError
            )

            tts = TextToSpeech(appContext) { status ->
                val requestToFallback = synchronized(this@TtsManager) {
                    isInitializing = false
                    val request = pendingSpeech
                    pendingSpeech = null
                    if (status == TextToSpeech.SUCCESS) {
                        isInitialized = true
                        if (request != null && request.generation == requestGeneration.get()) {
                            speakInternal(
                                appContext = appContext,
                                text = request.text,
                                locale = request.locale,
                                isPersian = request.isPersian,
                                speechRate = request.speechRate,
                                isAutoPlay = request.isAutoPlay,
                                generation = request.generation,
                                onError = request.onError
                            )
                        }
                        null
                    } else {
                        isInitialized = false
                        request
                    }
                }

                if (requestToFallback != null && requestToFallback.generation == requestGeneration.get()) {
                    if (requestToFallback.isPersian) {
                        launchPersianFallback(
                            appContext = appContext,
                            text = requestToFallback.text,
                            speechRate = requestToFallback.speechRate,
                            isAutoPlay = requestToFallback.isAutoPlay,
                            generation = requestToFallback.generation,
                            onError = requestToFallback.onError
                        )
                    } else {
                        val errMsg = appContext.getString(R.string.tts_error_not_ready)
                        Log.e(TAG, errMsg)
                        notifyError(appContext, errMsg, requestToFallback.isAutoPlay, requestToFallback.onError)
                    }
                }
            }
        }
    }

    private fun speakInternal(
        appContext: Context,
        text: String,
        locale: Locale,
        isPersian: Boolean,
        speechRate: Float,
        isAutoPlay: Boolean,
        generation: Long,
        onError: ((String) -> Unit)?
    ) {
        if (generation != requestGeneration.get()) return
        val engine = tts
        if (engine == null) {
            if (isPersian) {
                launchPersianFallback(appContext, text, speechRate, isAutoPlay, generation, onError)
            }
            return
        }

        if (isPersian) {
            try {
                val avail = engine.isLanguageAvailable(locale)
                val hasNativeVoice = avail >= TextToSpeech.LANG_AVAILABLE &&
                    runCatching {
                        val voices = engine.voices
                        voices.isNullOrEmpty() || voices.any { v ->
                            v.locale?.language.equals("fa", ignoreCase = true) && !v.isNetworkConnectionRequired
                        }
                    }.getOrDefault(false)

                if (hasNativeVoice) {
                    engine.setSpeechRate(speechRate.coerceIn(0.5f, 2.0f))
                    val langResult = engine.setLanguage(locale)
                    if (langResult != TextToSpeech.LANG_MISSING_DATA &&
                        langResult != TextToSpeech.LANG_NOT_SUPPORTED &&
                        langResult != TextToSpeech.ERROR
                    ) {
                        val speakResult = engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "yadin_tts_utterance")
                        if (speakResult != TextToSpeech.ERROR) {
                            return
                        }
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "Native Persian TTS unavailable, switching to cached fallback", e)
            }

            // Never fall back to Locale.US for Persian: use cached Google neural MP3 fallback instead
            launchPersianFallback(appContext, text, speechRate, isAutoPlay, generation, onError)
            return
        }

        try {
            engine.setSpeechRate(speechRate.coerceIn(0.5f, 2.0f))
            val result = engine.setLanguage(locale)
            if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                val fallbackResult = engine.setLanguage(Locale.US)
                val langName = locale.displayLanguage
                val errMsg = appContext.getString(R.string.tts_error_lang_missing, langName)
                Log.w(TAG, "Language $locale not supported. Fallback result: $fallbackResult")

                if (fallbackResult != TextToSpeech.LANG_MISSING_DATA && fallbackResult != TextToSpeech.LANG_NOT_SUPPORTED) {
                    engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "yadin_tts_utterance")
                }
                notifyError(appContext, errMsg, isAutoPlay, onError)
            } else {
                val speakResult = engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "yadin_tts_utterance")
                if (speakResult == TextToSpeech.ERROR) {
                    val errMsg = appContext.getString(R.string.tts_error_playback)
                    Log.e(TAG, errMsg)
                    notifyError(appContext, errMsg, isAutoPlay, onError)
                }
            }
        } catch (e: Exception) {
            val errMsg = appContext.getString(R.string.tts_error_engine, e.message ?: "")
            Log.e(TAG, "Error during TTS speak", e)
            notifyError(appContext, errMsg, isAutoPlay, onError)
        }
    }

    private fun launchPersianFallback(
        appContext: Context,
        text: String,
        speechRate: Float,
        isAutoPlay: Boolean,
        generation: Long,
        onError: ((String) -> Unit)?
    ) {
        synchronized(mediaLock) {
            activeFetchJob?.cancel()
            activeFetchJob = ttsScope.launch {
                try {
                    val chunks = splitTextForTts(text)
                    if (chunks.isEmpty()) return@launch
                    val cacheDir = File(appContext.cacheDir, FA_CACHE_DIR).apply { mkdirs() }
                    pruneCacheIfNeeded(cacheDir)

                    val audioFiles = ArrayList<File>(chunks.size)
                    for (chunk in chunks) {
                        if (!isActive || generation != requestGeneration.get()) return@launch
                        val file = ensurePersianAudioCached(cacheDir, chunk)
                        audioFiles.add(file)
                    }

                    for (file in audioFiles) {
                        if (!isActive || generation != requestGeneration.get()) return@launch
                        playAudioFileSuspend(file, speechRate, generation)
                    }
                } catch (e: Exception) {
                    if (generation != requestGeneration.get()) return@launch
                    Log.w(TAG, "Persian fallback TTS failed", e)
                    withContext(Dispatchers.Main) {
                        if (generation == requestGeneration.get()) {
                            val hintMsg = appContext.getString(R.string.tts_fa_offline_hint)
                            notifyError(appContext, hintMsg, isAutoPlay, onError)
                        }
                    }
                }
            }
        }
    }

    private fun ensurePersianAudioCached(cacheDir: File, chunk: String): File {
        val hash = sha256Hex("fa:$chunk")
        val targetFile = File(cacheDir, "$hash.mp3")
        if (targetFile.exists() && targetFile.length() > 128L) {
            targetFile.setLastModified(System.currentTimeMillis())
            return targetFile
        }

        val tempFile = File(cacheDir, "$hash.tmp")
        val encoded = URLEncoder.encode(chunk, "UTF-8")
        val endpoint = "https://translate.google.com/translate_tts?ie=UTF-8&tl=fa&client=tw-ob&q=$encoded"
        val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = HTTP_TIMEOUT_MS
            readTimeout = HTTP_TIMEOUT_MS
            setRequestProperty("User-Agent", BROWSER_USER_AGENT)
            setRequestProperty("Accept", "audio/mpeg, audio/*;q=0.9, */*;q=0.5")
        }

        try {
            val code = conn.responseCode
            if (code !in 200..299) {
                throw IllegalStateException("TTS HTTP $code")
            }
            conn.inputStream.use { input ->
                tempFile.outputStream().use { output ->
                    input.copyTo(output)
                }
            }
            if (!tempFile.exists() || tempFile.length() <= 128L) {
                tempFile.delete()
                throw IllegalStateException("Empty TTS audio payload")
            }
            if (targetFile.exists()) targetFile.delete()
            if (!tempFile.renameTo(targetFile)) {
                tempFile.copyTo(targetFile, overwrite = true)
                tempFile.delete()
            }
            return targetFile
        } catch (e: Exception) {
            tempFile.delete()
            throw e
        } finally {
            conn.disconnect()
        }
    }

    private suspend fun playAudioFileSuspend(
        audioFile: File,
        speechRate: Float,
        generation: Long
    ) = suspendCancellableCoroutine<Unit> { cont ->
        if (generation != requestGeneration.get()) {
            cont.resume(Unit)
            return@suspendCancellableCoroutine
        }

        val mp = MediaPlayer()
        fun releasePlayer() {
            synchronized(mediaLock) {
                if (activeMediaPlayer === mp) {
                    activeMediaPlayer = null
                }
            }
            runCatching {
                if (mp.isPlaying) mp.stop()
            }
            runCatching { mp.reset() }
            runCatching { mp.release() }
        }

        synchronized(mediaLock) {
            if (generation != requestGeneration.get()) {
                runCatching { mp.release() }
                cont.resume(Unit)
                return@suspendCancellableCoroutine
            }
            activeMediaPlayer?.let { prev ->
                runCatching { if (prev.isPlaying) prev.stop() }
                runCatching { prev.reset() }
                runCatching { prev.release() }
            }
            activeMediaPlayer = mp
        }

        cont.invokeOnCancellation {
            releasePlayer()
        }

        try {
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .build()
            )
            mp.setDataSource(audioFile.absolutePath)
            mp.setOnCompletionListener {
                releasePlayer()
                if (cont.isActive) cont.resume(Unit)
            }
            mp.setOnErrorListener { _, what, extra ->
                releasePlayer()
                if (cont.isActive) {
                    cont.resumeWith(Result.failure(IllegalStateException("MediaPlayer error $what/$extra")))
                }
                true
            }
            mp.prepare()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                runCatching {
                    mp.playbackParams = mp.playbackParams.setSpeed(speechRate.coerceIn(0.5f, 2.0f))
                }
            }
            mp.start()
        } catch (e: Exception) {
            releasePlayer()
            if (cont.isActive) {
                cont.resumeWith(Result.failure(e))
            }
        }
    }

    private fun stopMediaFallback() {
        synchronized(mediaLock) {
            activeFetchJob?.cancel()
            activeFetchJob = null
            activeMediaPlayer?.let { mp ->
                runCatching { if (mp.isPlaying) mp.stop() }
                runCatching { mp.reset() }
                runCatching { mp.release() }
            }
            activeMediaPlayer = null
        }
    }

    private fun pruneCacheIfNeeded(cacheDir: File) {
        try {
            val files = cacheDir.listFiles()?.filter { it.isFile } ?: return
            var totalBytes = files.sumOf { it.length() }
            if (totalBytes <= MAX_CACHE_BYTES) return
            val oldestFirst = files.sortedBy { it.lastModified() }
            for (f in oldestFirst) {
                if (totalBytes <= (MAX_CACHE_BYTES * 0.75).toLong()) break
                val len = f.length()
                if (f.delete()) {
                    totalBytes -= len
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun splitTextForTts(rawText: String): List<String> {
        val normalized = rawText
            .replace('\r', ' ')
            .replace('\n', ' ')
            .replace('\t', ' ')
            .replace(Regex("\\s+"), " ")
            .trim()
        if (normalized.isEmpty()) return emptyList()
        if (normalized.length <= MAX_CHUNK_CHARS) return listOf(normalized)

        val result = ArrayList<String>()
        var start = 0
        while (start < normalized.length) {
            val endLimit = minOf(normalized.length, start + MAX_CHUNK_CHARS)
            if (endLimit >= normalized.length) {
                result.add(normalized.substring(start).trim())
                break
            }
            var splitAt = -1
            for (idx in endLimit downTo (start + MAX_CHUNK_CHARS / 2)) {
                val ch = normalized[idx - 1]
                if (ch == '،' || ch == ',' || ch == '.' || ch == '؟' || ch == '!' || ch == ';' || ch == '؛' || ch == ' ') {
                    splitAt = idx
                    break
                }
            }
            if (splitAt <= start) splitAt = endLimit
            val piece = normalized.substring(start, splitAt).trim()
            if (piece.isNotEmpty()) result.add(piece)
            start = splitAt
        }
        return result
    }

    private fun sha256Hex(input: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    private fun notifyError(
        context: Context,
        message: String,
        isAutoPlay: Boolean,
        onError: ((String) -> Unit)?
    ) {
        if (onError != null) {
            onError(message)
        } else if (!isAutoPlay) {
            showToast(context, message)
        }
    }

    private fun showToast(context: Context, message: String) {
        try {
            Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
        } catch (_: Exception) {
            // Ignore UI errors on background threads
        }
    }

    fun shutdown() {
        requestGeneration.incrementAndGet()
        stopMediaFallback()
        synchronized(this) {
            try {
                tts?.stop()
                tts?.shutdown()
            } catch (e: Exception) {
                Log.e(TAG, "Error shutting down TTS", e)
            } finally {
                tts = null
                isInitialized = false
                isInitializing = false
                pendingSpeech = null
            }
        }
    }
}
