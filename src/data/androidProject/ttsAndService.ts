import type { AndroidSourceFile } from '../../types/reader';

export const TTS_AND_SERVICE_FILES: AndroidSourceFile[] = [
  {
    path: 'app/src/main/java/com/mosheng/reader/tts/TtsVoice.kt',
    module: 'tts',
    language: 'kotlin',
    summary: '微软 5 款热门中文神经语音枚举与 SSML 构造器',
    content: `package com.mosheng.reader.tts

import kotlin.math.roundToInt

enum class TtsVoice(
    val shortName: String,
    val displayName: String,
    val description: String
) {
    XIAOXIAO("zh-CN-XiaoxiaoNeural", "晓晓", "温暖自然女声（默认）"),
    XIAOYI("zh-CN-XiaoyiNeural", "晓伊", "活泼女声"),
    YUNXI("zh-CN-YunxiNeural", "云希", "阳光男声"),
    YUNJIAN("zh-CN-YunjianNeural", "云健", "沉稳解说男声"),
    XIAOXUAN("zh-CN-XiaoxuanNeural", "晓萱", "知性女声");

    companion object {
        fun fromShortName(name: String): TtsVoice {
            return entries.firstOrNull { it.shortName == name } ?: XIAOXIAO
        }

        fun formatProsodyRate(speed: Float): String {
            val clamped = speed.coerceIn(0.5f, 2.0f)
            val percent = ((clamped - 1.0f) * 100f).roundToInt()
            return if (percent >= 0) "+\${percent}%" else "\${percent}%"
        }

        fun buildSsml(text: String, voiceShortName: String, speed: Float): String {
            val escaped = text
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\\"", "&quot;")
                .replace("'", "&apos;")
            val rate = formatProsodyRate(speed)
            return "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='zh-CN'>" +
                "<voice name='$voiceShortName'>" +
                "<prosody pitch='+0Hz' rate='$rate' volume='+0%'>$escaped</prosody>" +
                "</voice></speak>"
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/tts/EdgeTtsClient.kt',
    module: 'tts',
    language: 'kotlin',
    summary: '微软 Edge TTS WebSocket/SSML 客户端（含 Sec-MS-GEC 鉴权与二进制音频拼接）+ Azure Speech REST 双引擎支持',
    content: `package com.mosheng.reader.tts

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

class EdgeTtsClient {

    companion object {
        private const val TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4"
        private const val CHROMIUM_VERSION = "130.0.2849.68"
        private const val WIN_EPOCH_OFFSET = 11644473600L
    }

    private val client = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(12, TimeUnit.SECONDS)
        .build()

    /**
     * 方案 A：通过 Edge TTS WebSocket + SSML 免费合成 MP3 音频流
     */
    suspend fun synthesizeEdge(
        text: String,
        voiceShortName: String = TtsVoice.XIAOXIAO.shortName,
        speed: Float = 1.0f
    ): ByteArray = suspendCancellableCoroutine { continuation ->
        val connectionId = UUID.randomUUID().toString().replace("-", "")
        val secMsGec = generateSecMsGec()
        val url = "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1" +
            "?TrustedClientToken=$TRUSTED_CLIENT_TOKEN" +
            "&Sec-MS-GEC=$secMsGec" +
            "&Sec-MS-GEC-Version=1-$CHROMIUM_VERSION" +
            "&ConnectionId=$connectionId"

        val request = Request.Builder()
            .url(url)
            .header("Pragma", "no-cache")
            .header("Cache-Control", "no-cache")
            .header("Origin", "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold")
            .header(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
                    "(KHTML, like Gecko) Chrome/$CHROMIUM_VERSION Safari/537.36 Edg/$CHROMIUM_VERSION"
            )
            .build()

        val audioBuffer = ByteArrayOutputStream()

        val ws = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                val timestamp = utcTimestamp()
                val configPayload = buildString {
                    append("X-Timestamp:$timestamp\\r\\n")
                    append("Content-Type:application/json; charset=utf-8\\r\\n")
                    append("Path:speech.config\\r\\n\\r\\n")
                    append(
                        """{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}"""
                    )
                }
                webSocket.send(configPayload)

                val requestId = UUID.randomUUID().toString().replace("-", "")
                val ssml = TtsVoice.buildSsml(text, voiceShortName, speed)
                val ssmlPayload = buildString {
                    append("X-RequestId:$requestId\\r\\n")
                    append("Content-Type:application/ssml+xml\\r\\n")
                    append("X-Timestamp:$timestamp\\r\\n")
                    append("Path:ssml\\r\\n\\r\\n")
                    append(ssml)
                }
                webSocket.send(ssmlPayload)
            }

            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                val raw = bytes.toByteArray()
                if (raw.size < 2) return
                val headerLen = ((raw[0].toInt() and 0xFF) shl 8) or (raw[1].toInt() and 0xFF)
                val audioStart = 2 + headerLen
                if (audioStart < raw.size) {
                    val headerText = String(raw, 2, headerLen, Charsets.UTF_8)
                    if (headerText.contains("Path:audio")) {
                        audioBuffer.write(raw, audioStart, raw.size - audioStart)
                    }
                }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (text.contains("Path:turn.end")) {
                    webSocket.close(1000, "done")
                    if (continuation.isActive) {
                        val result = audioBuffer.toByteArray()
                        if (result.isNotEmpty()) {
                            continuation.resume(result)
                        } else {
                            continuation.resumeWithException(IllegalStateException("Edge TTS 返回空音频"))
                        }
                    }
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (continuation.isActive) {
                    continuation.resumeWithException(t)
                }
            }
        })

        continuation.invokeOnCancellation {
            ws.cancel()
        }
    }

    /**
     * 方案 B（可选切换）：通过微软 Azure Speech REST API 合成 MP3 音频
     */
    suspend fun synthesizeAzureRest(
        text: String,
        voiceShortName: String,
        speed: Float,
        apiKey: String,
        region: String
    ): ByteArray = withContext(Dispatchers.IO) {
        val ssml = TtsVoice.buildSsml(text, voiceShortName, speed)
        val endpoint = "https://\${region.trim().lowercase()}.tts.speech.microsoft.com/cognitiveservices/v1"
        val request = Request.Builder()
            .url(endpoint)
            .header("Ocp-Apim-Subscription-Key", apiKey.trim())
            .header("Content-Type", "application/ssml+xml")
            .header("X-Microsoft-OutputFormat", "audio-24khz-48kbitrate-mono-mp3")
            .header("User-Agent", "MoShengReader/1.0")
            .post(ssml.toRequestBody("application/ssml+xml".toMediaType()))
            .build()

        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                error("Azure Speech 合成失败 HTTP \${response.code}")
            }
            response.body?.bytes() ?: error("Azure Speech 返回空响应体")
        }
    }

    private fun generateSecMsGec(): String {
        var ticks = (System.currentTimeMillis() / 1000L) + WIN_EPOCH_OFFSET
        ticks -= (ticks % 300L)
        val ticks100ns = ticks * 10_000_000L
        val payload = "\${ticks100ns}$TRUSTED_CLIENT_TOKEN"
        val digest = MessageDigest.getInstance("SHA-256").digest(payload.toByteArray(Charsets.US_ASCII))
        return digest.joinToString("") { "%02X".format(it) }
    }

    private fun utcTimestamp(): String {
        val formatter = SimpleDateFormat("EEE MMM dd yyyy HH:mm:ss 'GMT+0000 (Coordinated Universal Time)'", Locale.US)
        formatter.timeZone = TimeZone.getTimeZone("UTC")
        return formatter.format(Date())
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/tts/TtsAudioCacheManager.kt',
    module: 'tts',
    language: 'kotlin',
    summary: '本地音频磁盘缓存与后续段落协程预加载管理器，确保切段与翻页零卡顿',
    content: `package com.mosheng.reader.tts

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

class TtsAudioCacheManager(
    context: Context,
    private val ttsClient: EdgeTtsClient
) {
    private val cacheDir = File(context.cacheDir, "tts_segments").apply { mkdirs() }
    private val inflightLocks = ConcurrentHashMap<String, Mutex>()

    suspend fun getOrSynthesize(
        text: String,
        voiceId: String,
        speed: Float,
        useAzure: Boolean = false,
        azureKey: String = "",
        azureRegion: String = "eastasia"
    ): File = withContext(Dispatchers.IO) {
        val key = cacheKey(text, voiceId, speed)
        val targetFile = File(cacheDir, "$key.mp3")
        if (targetFile.exists() && targetFile.length() > 128) {
            targetFile.setLastModified(System.currentTimeMillis())
            return@withContext targetFile
        }

        val lock = inflightLocks.computeIfAbsent(key) { Mutex() }
        lock.withLock {
            if (targetFile.exists() && targetFile.length() > 128) {
                return@withLock targetFile
            }
            val bytes = if (useAzure && azureKey.isNotBlank()) {
                ttsClient.synthesizeAzureRest(text, voiceId, speed, azureKey, azureRegion)
            } else {
                ttsClient.synthesizeEdge(text, voiceId, speed)
            }
            val tmpFile = File(cacheDir, "$key.tmp")
            tmpFile.writeBytes(bytes)
            tmpFile.renameTo(targetFile)
            evictIfNeeded(maxBytes = 80L * 1024 * 1024)
            targetFile
        }
    }

    /**
     * 后台预加载接下来 N 个段落音频，消除段落切换停顿
     */
    fun preloadUpcoming(
        scope: CoroutineScope,
        paragraphs: List<String>,
        currentIndex: Int,
        preloadCount: Int = 2,
        voiceId: String,
        speed: Float,
        useAzure: Boolean = false,
        azureKey: String = "",
        azureRegion: String = "eastasia"
    ) {
        val start = currentIndex + 1
        val end = minOf(paragraphs.lastIndex, currentIndex + preloadCount)
        for (i in start..end) {
            val paragraph = paragraphs[i]
            scope.launch(Dispatchers.IO) {
                runCatching {
                    getOrSynthesize(paragraph, voiceId, speed, useAzure, azureKey, azureRegion)
                }
            }
        }
    }

    private fun cacheKey(text: String, voiceId: String, speed: Float): String {
        val raw = "$voiceId|\${"%.2f".format(speed)}|$text"
        return MessageDigest.getInstance("SHA-256")
            .digest(raw.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
            .take(32)
    }

    private fun evictIfNeeded(maxBytes: Long) {
        val files = cacheDir.listFiles()?.sortedBy { it.lastModified() } ?: return
        var total = files.sumOf { it.length() }
        for (file in files) {
            if (total <= maxBytes) break
            total -= file.length()
            file.delete()
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/tts/AudiobookService.kt',
    module: 'tts',
    language: 'kotlin',
    summary: 'Foreground MediaSessionService：支持后台熄屏听书、通知栏/锁屏控制、定时关闭与朗读段落高亮同步',
    content: `package com.mosheng.reader.tts

import android.net.Uri
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class AudiobookPlaybackState(
    val isPlaying: Boolean = false,
    val isLoadingSegment: Boolean = false,
    val bookId: String? = null,
    val bookTitle: String = "",
    val chapterIndex: Int = 0,
    val chapterTitle: String = "",
    val activeParagraphIndex: Int = -1,
    val sleepTimerRemainingSec: Int = 0,
    val errorMessage: String? = null
)

class AudiobookService : MediaSessionService() {

    companion object {
        private val _playbackState = MutableStateFlow(AudiobookPlaybackState())
        val playbackState: StateFlow<AudiobookPlaybackState> = _playbackState.asStateFlow()

        @Volatile
        var activeInstance: AudiobookService? = null
            private set
    }

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private lateinit var player: ExoPlayer
    private var mediaSession: MediaSession? = null
    private lateinit var cacheManager: TtsAudioCacheManager

    private var paragraphs: List<String> = emptyList()
    private var currentVoiceId: String = TtsVoice.XIAOXIAO.shortName
    private var currentSpeed: Float = 1.0f
    private var useAzure: Boolean = false
    private var azureKey: String = ""
    private var azureRegion: String = "eastasia"
    private var onChapterFinished: (() -> Unit)? = null
    private var sleepTimerJob: Job? = null
    private var playSegmentJob: Job? = null

    override fun onCreate() {
        super.onCreate()
        activeInstance = this
        cacheManager = TtsAudioCacheManager(this, EdgeTtsClient())

        val audioAttributes = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_SPEECH)
            .build()

        player = ExoPlayer.Builder(this)
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_LOCAL)
            .build()

        player.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_ENDED) {
                    advanceToNextParagraph()
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                _playbackState.value = _playbackState.value.copy(isPlaying = isPlaying)
            }
        })

        mediaSession = MediaSession.Builder(this, player).build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
        return mediaSession
    }

    fun startChapterPlayback(
        bookId: String,
        bookTitle: String,
        chapterIndex: Int,
        chapterTitle: String,
        chapterParagraphs: List<String>,
        startParagraphIndex: Int = 0,
        voiceId: String,
        speed: Float,
        useAzureApi: Boolean = false,
        azureApiKey: String = "",
        azureApiRegion: String = "eastasia",
        onFinishChapter: () -> Unit
    ) {
        paragraphs = chapterParagraphs
        currentVoiceId = voiceId
        currentSpeed = speed
        useAzure = useAzureApi
        azureKey = azureApiKey
        azureRegion = azureApiRegion
        onChapterFinished = onFinishChapter

        _playbackState.value = _playbackState.value.copy(
            bookId = bookId,
            bookTitle = bookTitle,
            chapterIndex = chapterIndex,
            chapterTitle = chapterTitle,
            errorMessage = null
        )

        playParagraph(startParagraphIndex.coerceIn(0, (paragraphs.lastIndex).coerceAtLeast(0)))
    }

    fun playParagraph(index: Int) {
        if (index !in paragraphs.indices) return
        playSegmentJob?.cancel()
        playSegmentJob = serviceScope.launch {
            _playbackState.value = _playbackState.value.copy(
                activeParagraphIndex = index,
                isLoadingSegment = true,
                errorMessage = null
            )

            // 预加载后续 2 段音频
            cacheManager.preloadUpcoming(
                scope = serviceScope,
                paragraphs = paragraphs,
                currentIndex = index,
                preloadCount = 2,
                voiceId = currentVoiceId,
                speed = currentSpeed,
                useAzure = useAzure,
                azureKey = azureKey,
                azureRegion = azureRegion
            )

            runCatching {
                cacheManager.getOrSynthesize(
                    text = paragraphs[index],
                    voiceId = currentVoiceId,
                    speed = currentSpeed,
                    useAzure = useAzure,
                    azureKey = azureKey,
                    azureRegion = azureRegion
                )
            }.onSuccess { audioFile ->
                val state = _playbackState.value
                val mediaItem = MediaItem.Builder()
                    .setUri(Uri.fromFile(audioFile))
                    .setMediaMetadata(
                        MediaMetadata.Builder()
                            .setTitle(state.chapterTitle)
                            .setArtist(state.bookTitle)
                            .build()
                    )
                    .build()
                player.setMediaItem(mediaItem)
                player.prepare()
                player.play()
                _playbackState.value = state.copy(isLoadingSegment = false, isPlaying = true)
            }.onFailure { err ->
                _playbackState.value = _playbackState.value.copy(
                    isLoadingSegment = false,
                    isPlaying = false,
                    errorMessage = err.message ?: "语音合成失败"
                )
            }
        }
    }

    fun togglePlayPause() {
        if (player.isPlaying) {
            player.pause()
        } else {
            player.play()
        }
    }

    fun stopPlayback() {
        playSegmentJob?.cancel()
        player.stop()
        _playbackState.value = _playbackState.value.copy(
            isPlaying = false,
            isLoadingSegment = false,
            activeParagraphIndex = -1
        )
    }

    fun setSleepTimer(minutes: Int) {
        sleepTimerJob?.cancel()
        if (minutes <= 0) {
            _playbackState.value = _playbackState.value.copy(sleepTimerRemainingSec = 0)
            return
        }
        sleepTimerJob = serviceScope.launch {
            var remaining = minutes * 60
            while (remaining > 0) {
                _playbackState.value = _playbackState.value.copy(sleepTimerRemainingSec = remaining)
                delay(1000L)
                remaining -= 1
            }
            _playbackState.value = _playbackState.value.copy(sleepTimerRemainingSec = 0)
            player.pause()
        }
    }

    private fun advanceToNextParagraph() {
        val next = _playbackState.value.activeParagraphIndex + 1
        if (next in paragraphs.indices) {
            playParagraph(next)
        } else {
            onChapterFinished?.invoke()
        }
    }

    override fun onDestroy() {
        activeInstance = null
        sleepTimerJob?.cancel()
        playSegmentJob?.cancel()
        mediaSession?.release()
        player.release()
        serviceScope.cancel()
        super.onDestroy()
    }
}
`,
  },
];
