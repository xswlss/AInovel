import type { AndroidSourceFile } from '../../types/reader';

export const DATA_AND_PARSER_FILES: AndroidSourceFile[] = [
  {
    path: 'app/src/main/java/com/mosheng/reader/parser/ChapterParserService.kt',
    module: 'parser',
    language: 'kotlin',
    summary: '核心章节正则解析服务类：从整本书文本提取章节标题与精确字符索引区间，支撑 UI 目录跳转与断点定位',
    content: `package com.mosheng.reader.parser

/**
 * 章节导航索引模型，记录章节标题及在整本书文本中的精确字符起止位置。
 */
data class ChapterMarker(
    val index: Int,
    val title: String,
    val startCharIndex: Int,
    val endCharIndex: Int,
    val contentStartCharIndex: Int,
    val charLength: Int,
    val preview: String
)

/**
 * ChapterParserService
 *
 * 接收整本书的纯文本字符串，基于多规则正则表达式识别中/英文章节标题，
 * 提取每个章节的名称及其在原文中的精确字符索引区间，供目录抽屉、进度条与断点续读使用。
 */
class ChapterParserService(
    private val fallbackChunkSize: Int = 3500
) {

    companion object {
        // 匹配常见中文网文/出版书章节标题（第一章、第120回、卷二 第五节、序章、楔子、尾声、番外等）
        // 以及英文章节标题（Chapter 1, CHAPTER XII, Prologue, Epilogue）
        private val CHAPTER_LINE_REGEX = Regex(
            pattern = """^[\u3000\s]*((?:(?:卷[零〇一二两三四五六七八九十百千万0-9]{1,5}\s*)?第[零〇一二两三四五六七八九十百千万0-9]{1,8}[章节回卷集部篇])|(?:[序楔引尾终][章子声]?)|(?:番外(?:篇)?)|(?:正文\s*第?[0-9零一二三四五六七八九十百千万]+[章节回]?)|(?:Chapter\s+[0-9IVXLCDM]+)|(?:Prologue|Epilogue))(?:\s*[:：\-—·.]?\s*.{0,48})?[\u3000\s]*$""",
            options = setOf(RegexOption.MULTILINE, RegexOption.IGNORE_CASE)
        )
    }

    /**
     * 解析整本书字符串，返回按字符位置递增排列的章节索引列表。
     */
    fun parseChapters(
        fullText: String,
        fallbackTitle: String = "正文"
    ): List<ChapterMarker> {
        if (fullText.isBlank()) return emptyList()

        val matches = CHAPTER_LINE_REGEX.findAll(fullText)
            .filter { match -> match.value.trim().length <= 56 }
            .toList()

        if (matches.isEmpty()) {
            return buildFallbackChunks(fullText, fallbackTitle)
        }

        val markers = mutableListOf<ChapterMarker>()

        // 如果第一章之前存在足够长度的引文/楔子内容，保留为序幕章节
        val firstStart = matches.first().range.first
        if (firstStart > 0) {
            val preamble = fullText.substring(0, firstStart).trim()
            if (preamble.length >= 30) {
                markers.add(
                    ChapterMarker(
                        index = 0,
                        title = "序幕",
                        startCharIndex = 0,
                        endCharIndex = firstStart,
                        contentStartCharIndex = 0,
                        charLength = firstStart,
                        preview = buildPreview(preamble)
                    )
                )
            }
        }

        matches.forEachIndexed { i, match ->
            val startIdx = match.range.first
            val titleEndIdx = (match.range.last + 1).coerceAtMost(fullText.length)
            val nextStartIdx = if (i + 1 < matches.size) {
                matches[i + 1].range.first
            } else {
                fullText.length
            }

            val cleanTitle = match.value.trim().replace(Regex("\\s+"), " ")
            val bodySlice = fullText.substring(titleEndIdx, nextStartIdx).trim()

            markers.add(
                ChapterMarker(
                    index = markers.size,
                    title = cleanTitle,
                    startCharIndex = startIdx,
                    endCharIndex = nextStartIdx,
                    contentStartCharIndex = titleEndIdx,
                    charLength = (nextStartIdx - startIdx).coerceAtLeast(0),
                    preview = buildPreview(bodySlice)
                )
            )
        }

        return markers
    }

    /**
     * 根据 ChapterMarker 从整本原文中截取该章正文段落列表，供阅读器渲染与 TTS 分段朗读。
     */
    fun extractChapterParagraphs(fullText: String, marker: ChapterMarker): List<String> {
        val safeStart = marker.contentStartCharIndex.coerceIn(0, fullText.length)
        val safeEnd = marker.endCharIndex.coerceIn(safeStart, fullText.length)
        val body = fullText.substring(safeStart, safeEnd)
        return body
            .replace("\r\n", "\n")
            .replace("\r", "\n")
            .split('\n')
            .map { it.trim('\u3000', ' ', '\t') }
            .filter { it.isNotEmpty() }
            .ifEmpty { listOf(marker.title) }
    }

    /**
     * 通过二分查找根据当前阅读字符偏移量快速定位所在章节（O(log N)），用于断点续读与进度条联动。
     */
    fun findChapterAtCharIndex(markers: List<ChapterMarker>, charIndex: Int): ChapterMarker? {
        if (markers.isEmpty()) return null
        val clamped = charIndex.coerceIn(0, markers.last().endCharIndex)
        var low = 0
        var high = markers.lastIndex
        while (low <= high) {
            val mid = (low + high) ushr 1
            val current = markers[mid]
            when {
                clamped < current.startCharIndex -> high = mid - 1
                clamped >= current.endCharIndex && mid < markers.lastIndex -> low = mid + 1
                else -> return current
            }
        }
        return markers.first()
    }

    private fun buildFallbackChunks(fullText: String, fallbackTitle: String): List<ChapterMarker> {
        if (fullText.length <= fallbackChunkSize) {
            return listOf(
                ChapterMarker(
                    index = 0,
                    title = fallbackTitle,
                    startCharIndex = 0,
                    endCharIndex = fullText.length,
                    contentStartCharIndex = 0,
                    charLength = fullText.length,
                    preview = buildPreview(fullText)
                )
            )
        }

        val chunks = mutableListOf<ChapterMarker>()
        var cursor = 0
        while (cursor < fullText.length) {
            var end = (cursor + fallbackChunkSize).coerceAtMost(fullText.length)
            if (end < fullText.length) {
                val nextNewline = fullText.indexOf('\n', end)
                if (nextNewline != -1 && nextNewline - end < 400) {
                    end = nextNewline + 1
                }
            }
            val slice = fullText.substring(cursor, end)
            chunks.add(
                ChapterMarker(
                    index = chunks.size,
                    title = "第 \${chunks.size + 1} 节",
                    startCharIndex = cursor,
                    endCharIndex = end,
                    contentStartCharIndex = cursor,
                    charLength = end - cursor,
                    preview = buildPreview(slice)
                )
            )
            cursor = end
        }
        return chunks
    }

    private fun buildPreview(text: String): String {
        return text
            .replace(Regex("[\\r\\n\\u3000\\s]+"), " ")
            .trim()
            .take(64)
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/parser/CharsetDetector.kt',
    module: 'parser',
    language: 'kotlin',
    summary: 'TXT 字符编码自动识别器：兼容 UTF-8 / UTF-16 / GB18030 / GBK，彻底杜绝中文乱码',
    content: `package com.mosheng.reader.parser

import java.nio.ByteBuffer
import java.nio.charset.Charset
import java.nio.charset.CodingErrorAction

data class DecodedBookText(
    val text: String,
    val charsetName: String
)

object CharsetDetector {

    private val GB18030: Charset = Charset.forName("GB18030")

    fun decodeBytes(bytes: ByteArray): DecodedBookText {
        // 1. 优先判断 BOM 头部签名
        if (bytes.size >= 3 &&
            bytes[0] == 0xEF.toByte() &&
            bytes[1] == 0xBB.toByte() &&
            bytes[2] == 0xBF.toByte()
        ) {
            return DecodedBookText(
                text = String(bytes, 3, bytes.size - 3, Charsets.UTF_8),
                charsetName = "UTF-8"
            )
        }
        if (bytes.size >= 2 && bytes[0] == 0xFF.toByte() && bytes[1] == 0xFE.toByte()) {
            return DecodedBookText(
                text = String(bytes, 2, bytes.size - 2, Charsets.UTF_16LE),
                charsetName = "UTF-16LE"
            )
        }
        if (bytes.size >= 2 && bytes[0] == 0xFE.toByte() && bytes[1] == 0xFF.toByte()) {
            return DecodedBookText(
                text = String(bytes, 2, bytes.size - 2, Charsets.UTF_16BE),
                charsetName = "UTF-16BE"
            )
        }

        // 2. 严格 UTF-8 校验：任何非法 GBK 字节序都会抛出 CharacterCodingException
        val utf8Decoder = Charsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT)

        try {
            val decoded = utf8Decoder.decode(ByteBuffer.wrap(bytes)).toString()
            return DecodedBookText(text = decoded, charsetName = "UTF-8")
        } catch (_: CharacterCodingException) {
            // 非合法 UTF-8，进入 GB18030 (完全兼容 GBK / GB2312) 与宽容 UTF-8 评分对比
        }

        val sampleLen = minOf(bytes.size, 32 * 1024)
        val gbSample = String(bytes, 0, sampleLen, GB18030)
        val utf8Sample = String(bytes, 0, sampleLen, Charsets.UTF_8)

        return if (scoreCjkReadability(gbSample) >= scoreCjkReadability(utf8Sample)) {
            DecodedBookText(text = String(bytes, GB18030), charsetName = "GB18030")
        } else {
            DecodedBookText(text = String(bytes, Charsets.UTF_8), charsetName = "UTF-8")
        }
    }

    private fun scoreCjkReadability(sample: String): Int {
        var score = 0
        for (ch in sample) {
            when (val code = ch.code) {
                0xFFFD -> score -= 20
                in 0x4E00..0x9FFF, in 0x3000..0x303F, in 0xFF00..0xFFEF -> score += 3
                else -> if (code < 0x20 && code != 0x09 && code != 0x0A && code != 0x0D) {
                    score -= 10
                }
            }
        }
        return score
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/parser/EpubBookParser.kt',
    module: 'parser',
    language: 'kotlin',
    summary: '本地 EPUB 解析器：提取 OPF 元数据、封面图、NCX 目录与 Spine 正文章节',
    content: `package com.mosheng.reader.parser

import android.content.Context
import android.net.Uri
import org.jsoup.Jsoup
import org.jsoup.parser.Parser
import java.io.File
import java.util.zip.ZipInputStream

data class ParsedEpubBook(
    val title: String,
    val author: String,
    val coverFilePath: String?,
    val chapters: List<ParsedChapterData>
)

data class ParsedChapterData(
    val index: Int,
    val title: String,
    val content: String,
    val startCharIndex: Int,
    val endCharIndex: Int
)

class EpubBookParser(private val context: Context) {

    fun parse(uri: Uri, bookId: String, fallbackFileName: String): ParsedEpubBook {
        val entries = LinkedHashMap<String, ByteArray>()
        context.contentResolver.openInputStream(uri)?.use { input ->
            ZipInputStream(input).use { zis ->
                var entry = zis.nextEntry
                while (entry != null) {
                    if (!entry.isDirectory) {
                        entries[entry.name] = zis.readBytes()
                    }
                    zis.closeEntry()
                    entry = zis.nextEntry
                }
            }
        } ?: error("无法读取 EPUB 文件流")

        val containerXml = entries["META-INF/container.xml"]?.toString(Charsets.UTF_8)
            ?: error("缺少 META-INF/container.xml")
        val opfPath = Jsoup.parse(containerXml, "", Parser.xmlParser())
            .selectFirst("rootfile")
            ?.attr("full-path")
            ?: error("无法定位 OPF 清单路径")

        val opfDir = opfPath.substringBeforeLast('/', "")
        val opfXml = entries[opfPath]?.toString(Charsets.UTF_8)
            ?: error("无法读取 OPF 文件：$opfPath")
        val opfDoc = Jsoup.parse(opfXml, "", Parser.xmlParser())

        val title = opfDoc.selectFirst("dc|title, title")?.text()?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: fallbackFileName.removeSuffix(".epub")
        val author = opfDoc.selectFirst("dc|creator, creator")?.text()?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: "佚名"

        // 构建 manifest 映射
        val manifest = HashMap<String, Pair<String, String>>()
        opfDoc.select("manifest > item").forEach { item ->
            val id = item.attr("id")
            val href = item.attr("href")
            val mediaType = item.attr("media-type")
            if (id.isNotEmpty() && href.isNotEmpty()) {
                manifest[id] = href to mediaType
            }
        }

        // 提取封面并持久化至私有目录
        val coverId = opfDoc.selectFirst("meta[name=cover]")?.attr("content")
        val coverHref = coverId?.let { manifest[it]?.first }
            ?: manifest.values.firstOrNull { (href, mime) ->
                mime.startsWith("image/") && href.contains("cover", ignoreCase = true)
            }?.first

        var coverFilePath: String? = null
        if (coverHref != null) {
            val resolvedCover = resolvePath(opfDir, coverHref)
            val coverBytes = entries[resolvedCover]
            if (coverBytes != null) {
                val coversDir = File(context.filesDir, "covers").apply { mkdirs() }
                val outFile = File(coversDir, "$bookId.jpg")
                outFile.writeBytes(coverBytes)
                coverFilePath = outFile.absolutePath
            }
        }

        // 解析 NCX 章节标题
        val tocMap = HashMap<String, String>()
        val ncxHref = manifest.values.firstOrNull { (href, mime) ->
            mime == "application/x-dtbncx+xml" || href.endsWith(".ncx", ignoreCase = true)
        }?.first
        if (ncxHref != null) {
            val ncxPath = resolvePath(opfDir, ncxHref)
            val ncxDir = ncxPath.substringBeforeLast('/', "")
            entries[ncxPath]?.toString(Charsets.UTF_8)?.let { ncxXml ->
                val ncxDoc = Jsoup.parse(ncxXml, "", Parser.xmlParser())
                ncxDoc.select("navPoint").forEach { np ->
                    val label = np.selectFirst("navLabel > text")?.text()?.trim()
                    val src = np.selectFirst("content")?.attr("src")?.substringBefore('#')
                    if (!label.isNullOrEmpty() && !src.isNullOrEmpty()) {
                        tocMap.putIfAbsent(resolvePath(ncxDir, src), label)
                    }
                }
            }
        }

        // 按 Spine 顺序读取章节正文
        val chapters = mutableListOf<ParsedChapterData>()
        var charOffset = 0
        opfDoc.select("spine > itemref").forEach { itemref ->
            val idref = itemref.attr("idref")
            val href = manifest[idref]?.first ?: return@forEach
            val fullPath = resolvePath(opfDir, href)
            val htmlBytes = entries[fullPath] ?: return@forEach
            val doc = Jsoup.parse(htmlBytes.toString(Charsets.UTF_8))
            doc.select("script, style, svg").remove()

            val paragraphs = doc.select("p, h1, h2, h3, blockquote, li")
                .map { it.text().trim() }
                .filter { it.isNotEmpty() }
                .ifEmpty {
                    doc.body().text().split('\n').map { it.trim() }.filter { it.isNotEmpty() }
                }

            if (paragraphs.isNotEmpty()) {
                val chapterTitle = tocMap[fullPath]
                    ?: doc.selectFirst("h1, h2, h3, title")?.text()?.trim()
                    ?: "第 \${chapters.size + 1} 章"
                val content = paragraphs.joinToString("\n")
                val start = charOffset
                val end = start + content.length
                chapters.add(
                    ParsedChapterData(
                        index = chapters.size,
                        title = chapterTitle,
                        content = content,
                        startCharIndex = start,
                        endCharIndex = end
                    )
                )
                charOffset = end + 1
            }
        }

        return ParsedEpubBook(
            title = title,
            author = author,
            coverFilePath = coverFilePath,
            chapters = chapters
        )
    }

    private fun resolvePath(baseDir: String, relative: String): String {
        val clean = relative.substringBefore('#').substringBefore('?')
        val combined = if (baseDir.isEmpty()) clean else "$baseDir/$clean"
        val stack = ArrayDeque<String>()
        combined.split('/').forEach { segment ->
            when {
                segment.isEmpty() || segment == "." -> Unit
                segment == ".." -> if (stack.isNotEmpty()) stack.removeLast()
                else -> stack.addLast(segment)
            }
        }
        return stack.joinToString("/")
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/data/db/Entities.kt',
    module: 'data',
    language: 'kotlin',
    summary: 'Room 数据库实体：书籍表、章节索引表（含字符起止偏移）与断点续读进度表',
    content: `package com.mosheng.reader.data.db

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(tableName = "books")
data class BookEntity(
    @PrimaryKey val id: String,
    val title: String,
    val author: String,
    val format: String, // "TXT" or "EPUB"
    val sourceUri: String,
    val localTextPath: String?,
    val coverPath: String?,
    val encoding: String,
    val totalChars: Int,
    val isPinned: Boolean = false,
    val addedAt: Long = System.currentTimeMillis(),
    val lastReadAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "chapters",
    foreignKeys = [
        ForeignKey(
            entity = BookEntity::class,
            parentColumns = ["id"],
            childColumns = ["bookId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index(value = ["bookId", "chapterIndex"], unique = true)]
)
data class ChapterEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val bookId: String,
    val chapterIndex: Int,
    val title: String,
    val startCharIndex: Int,
    val endCharIndex: Int,
    val content: String
)

@Entity(
    tableName = "reading_progress",
    foreignKeys = [
        ForeignKey(
            entity = BookEntity::class,
            parentColumns = ["id"],
            childColumns = ["bookId"],
            onDelete = ForeignKey.CASCADE
        )
    ]
)
data class ReadingProgressEntity(
    @PrimaryKey val bookId: String,
    val chapterIndex: Int,
    val paragraphIndex: Int,
    val charOffset: Int,
    val scrollOffsetPx: Int,
    val progressPercent: Int,
    val updatedAt: Long = System.currentTimeMillis()
)
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/data/db/BookDao.kt',
    module: 'data',
    language: 'kotlin',
    summary: 'Room DAO：Flow 响应式书架排序（置顶优先）、章节查询与断点续读保存',
    content: `package com.mosheng.reader.data.db

import androidx.room.Dao
import androidx.room.Embedded
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Relation
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

data class BookWithProgress(
    @Embedded val book: BookEntity,
    @Relation(
        parentColumn = "id",
        entityColumn = "bookId"
    )
    val progress: ReadingProgressEntity?
)

@Dao
interface BookDao {

    @Transaction
    @Query("SELECT * FROM books ORDER BY isPinned DESC, lastReadAt DESC")
    fun observeBookshelf(): Flow<List<BookWithProgress>>

    @Query("SELECT * FROM books WHERE id = :bookId LIMIT 1")
    suspend fun getBookById(bookId: String): BookEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertBook(book: BookEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertChapters(chapters: List<ChapterEntity>)

    @Query("SELECT * FROM chapters WHERE bookId = :bookId ORDER BY chapterIndex ASC")
    suspend fun getChaptersForBook(bookId: String): List<ChapterEntity>

    @Query("SELECT * FROM chapters WHERE bookId = :bookId AND chapterIndex = :index LIMIT 1")
    suspend fun getChapter(bookId: String, index: Int): ChapterEntity?

    @Query("SELECT * FROM reading_progress WHERE bookId = :bookId LIMIT 1")
    suspend fun getProgress(bookId: String): ReadingProgressEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertProgress(progress: ReadingProgressEntity)

    @Query("UPDATE books SET isPinned = :pinned WHERE id = :bookId")
    suspend fun setPinned(bookId: String, pinned: Boolean)

    @Query("UPDATE books SET lastReadAt = :timestamp WHERE id = :bookId")
    suspend fun touchLastRead(bookId: String, timestamp: Long = System.currentTimeMillis())

    @Query("DELETE FROM books WHERE id = :bookId")
    suspend fun deleteBookById(bookId: String)
}
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/data/db/AppDatabase.kt',
    module: 'data',
    language: 'kotlin',
    summary: 'Room 数据库单例入口',
    content: `package com.mosheng.reader.data.db

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [BookEntity::class, ChapterEntity::class, ReadingProgressEntity::class],
    version = 1,
    exportSchema = false
)
abstract class AppDatabase : RoomDatabase() {

    abstract fun bookDao(): BookDao

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun getInstance(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "mosheng_reader.db"
                ).build().also { INSTANCE = it }
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/data/prefs/ReaderPreferencesRepository.kt',
    module: 'data',
    language: 'kotlin',
    summary: 'DataStore 偏好持久化：阅读主题、字号、行距、页边距与微软神经语音听书配置',
    content: `package com.mosheng.reader.data.prefs

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.mosheng.reader.tts.TtsVoice
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.readerDataStore by preferencesDataStore(name = "reader_preferences")

enum class ReaderThemeMode {
    DAY_WHITE,
    EYE_CARE_PARCHMENT,
    NIGHT_DARK
}

data class ReaderPreferences(
    val theme: ReaderThemeMode = ReaderThemeMode.EYE_CARE_PARCHMENT,
    val fontSizeSp: Int = 18,
    val lineHeightMultiplier: Float = 1.8f,
    val horizontalMarginDp: Int = 22,
    val ttsVoiceId: String = TtsVoice.XIAOXIAO.shortName,
    val ttsSpeed: Float = 1.0f,
    val ttsSleepTimerMinutes: Int = 0,
    val useAzureApi: Boolean = false,
    val azureApiKey: String = "",
    val azureRegion: String = "eastasia"
)

class ReaderPreferencesRepository(private val context: Context) {

    private object Keys {
        val THEME = stringPreferencesKey("theme")
        val FONT_SIZE = intPreferencesKey("font_size_sp")
        val LINE_HEIGHT = floatPreferencesKey("line_height_multiplier")
        val MARGIN_DP = intPreferencesKey("horizontal_margin_dp")
        val TTS_VOICE = stringPreferencesKey("tts_voice_id")
        val TTS_SPEED = floatPreferencesKey("tts_speed")
        val SLEEP_TIMER = intPreferencesKey("tts_sleep_timer_minutes")
        val USE_AZURE = intPreferencesKey("tts_use_azure")
        val AZURE_KEY = stringPreferencesKey("azure_api_key")
        val AZURE_REGION = stringPreferencesKey("azure_region")
    }

    val preferencesFlow: Flow<ReaderPreferences> = context.readerDataStore.data.map { prefs ->
        ReaderPreferences(
            theme = runCatching {
                ReaderThemeMode.valueOf(prefs[Keys.THEME] ?: ReaderThemeMode.EYE_CARE_PARCHMENT.name)
            }.getOrDefault(ReaderThemeMode.EYE_CARE_PARCHMENT),
            fontSizeSp = prefs[Keys.FONT_SIZE] ?: 18,
            lineHeightMultiplier = prefs[Keys.LINE_HEIGHT] ?: 1.8f,
            horizontalMarginDp = prefs[Keys.MARGIN_DP] ?: 22,
            ttsVoiceId = prefs[Keys.TTS_VOICE] ?: TtsVoice.XIAOXIAO.shortName,
            ttsSpeed = prefs[Keys.TTS_SPEED] ?: 1.0f,
            ttsSleepTimerMinutes = prefs[Keys.SLEEP_TIMER] ?: 0,
            useAzureApi = (prefs[Keys.USE_AZURE] ?: 0) == 1,
            azureApiKey = prefs[Keys.AZURE_KEY] ?: "",
            azureRegion = prefs[Keys.AZURE_REGION] ?: "eastasia"
        )
    }

    suspend fun updateTheme(theme: ReaderThemeMode) {
        context.readerDataStore.edit { it[Keys.THEME] = theme.name }
    }

    suspend fun updateTypography(fontSizeSp: Int, lineHeight: Float, marginDp: Int) {
        context.readerDataStore.edit {
            it[Keys.FONT_SIZE] = fontSizeSp.coerceIn(14, 28)
            it[Keys.LINE_HEIGHT] = lineHeight.coerceIn(1.4f, 2.3f)
            it[Keys.MARGIN_DP] = marginDp.coerceIn(12, 48)
        }
    }

    suspend fun updateTtsConfig(
        voiceId: String,
        speed: Float,
        sleepTimerMinutes: Int,
        useAzureApi: Boolean = false,
        azureKey: String = "",
        azureRegion: String = "eastasia"
    ) {
        context.readerDataStore.edit {
            it[Keys.TTS_VOICE] = voiceId
            it[Keys.TTS_SPEED] = speed.coerceIn(0.5f, 2.0f)
            it[Keys.SLEEP_TIMER] = sleepTimerMinutes
            it[Keys.USE_AZURE] = if (useAzureApi) 1 else 0
            it[Keys.AZURE_KEY] = azureKey
            it[Keys.AZURE_REGION] = azureRegion
        }
    }
}
`,
  },
];
