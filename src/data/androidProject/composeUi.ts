import type { AndroidSourceFile } from '../../types/reader';

export const COMPOSE_UI_FILES: AndroidSourceFile[] = [
  {
    path: 'app/src/main/java/com/mosheng/reader/ui/theme/ReaderTheme.kt',
    module: 'ui',
    language: 'kotlin',
    summary: 'Material Design 3 护眼阅读配色系统：日间白、护眼羊皮纸、夜间深色模式',
    content: `package com.mosheng.reader.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import com.mosheng.reader.data.prefs.ReaderThemeMode

data class ReaderPalette(
    val canvas: Color,
    val surface: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val accent: Color,
    val highlightParagraph: Color
)

fun readerPaletteFor(mode: ReaderThemeMode): ReaderPalette = when (mode) {
    ReaderThemeMode.DAY_WHITE -> ReaderPalette(
        canvas = Color(0xFFFFFFFF),
        surface = Color(0xFFF6F6F4),
        textPrimary = Color(0xFF1C1917),
        textSecondary = Color(0xFF6B7280),
        accent = Color(0xFF0F766E),
        highlightParagraph = Color(0x1A0F766E)
    )
    ReaderThemeMode.EYE_CARE_PARCHMENT -> ReaderPalette(
        canvas = Color(0xFFF4ECD8),
        surface = Color(0xFFEBE0C7),
        textPrimary = Color(0xFF33291E),
        textSecondary = Color(0xFF766552),
        accent = Color(0xFF8C4A27),
        highlightParagraph = Color(0x228C4A27)
    )
    ReaderThemeMode.NIGHT_DARK -> ReaderPalette(
        canvas = Color(0xFF141619),
        surface = Color(0xFF1E2228),
        textPrimary = Color(0xFFD6DAE0),
        textSecondary = Color(0xFF8A94A3),
        accent = Color(0xFF5EEAD4),
        highlightParagraph = Color(0x245EEAD4)
    )
}

@Composable
fun MoShengTheme(
    themeMode: ReaderThemeMode,
    content: @Composable () -> Unit
) {
    val colorScheme = when (themeMode) {
        ReaderThemeMode.NIGHT_DARK -> darkColorScheme(
            primary = Color(0xFF5EEAD4),
            background = Color(0xFF141619),
            surface = Color(0xFF1E2228),
            onBackground = Color(0xFFD6DAE0),
            onSurface = Color(0xFFD6DAE0)
        )
        ReaderThemeMode.EYE_CARE_PARCHMENT -> lightColorScheme(
            primary = Color(0xFF8C4A27),
            background = Color(0xFFF4ECD8),
            surface = Color(0xFFEBE0C7),
            onBackground = Color(0xFF33291E),
            onSurface = Color(0xFF33291E)
        )
        ReaderThemeMode.DAY_WHITE -> lightColorScheme(
            primary = Color(0xFF0F766E),
            background = Color(0xFFFFFFFF),
            surface = Color(0xFFF6F6F4),
            onBackground = Color(0xFF1C1917),
            onSurface = Color(0xFF1C1917)
        )
    }

    MaterialTheme(colorScheme = colorScheme, content = content)
}
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/ui/bookshelf/BookshelfScreen.kt',
    module: 'ui',
    language: 'kotlin',
    summary: '书架页面：SAF 批量导入 TXT/EPUB 与文件夹扫描、封面网格、阅读进度与长按置顶/删除',
    content: `package com.mosheng.reader.ui.bookshelf

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.mosheng.reader.data.db.BookWithProgress
import java.io.File

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun BookshelfScreen(
    books: List<BookWithProgress>,
    onImportFiles: (List<Uri>) -> Unit,
    onScanFolder: (Uri) -> Unit,
    onOpenBook: (String) -> Unit,
    onTogglePin: (String, Boolean) -> Unit,
    onDeleteBook: (String) -> Unit
) {
    val context = LocalContext.current
    var selectedForAction by remember { mutableStateOf<BookWithProgress?>(null) }

    // SAF 批量选择本地 TXT / EPUB 文件
    val filePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        uris.forEach { uri ->
            runCatching {
                context.contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
            }
        }
        if (uris.isNotEmpty()) onImportFiles(uris)
    }

    // SAF 文件夹自动扫描导入
    val folderPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocumentTree()
    ) { treeUri ->
        if (treeUri != null) {
            runCatching {
                context.contentResolver.takePersistableUriPermission(
                    treeUri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
            }
            onScanFolder(treeUri)
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("墨声书架", fontWeight = FontWeight.SemiBold) },
                actions = {
                    IconButton(onClick = { folderPicker.launch(null) }) {
                        Icon(Icons.Default.FolderOpen, contentDescription = "扫描文件夹")
                    }
                }
            )
        },
        floatingActionButton = {
            FloatingActionButton(
                onClick = {
                    filePicker.launch(arrayOf("text/plain", "application/epub+zip"))
                }
            ) {
                Icon(Icons.Default.Add, contentDescription = "导入本地书籍")
            }
        }
    ) { innerPadding ->
        if (books.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = "点击右下角 + 导入本地 TXT / EPUB 小说",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        } else {
            LazyVerticalGrid(
                columns = GridCells.Adaptive(minSize = 112.dp),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                items(books, key = { it.book.id }) { item ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .combinedClickable(
                                onClick = { onOpenBook(item.book.id) },
                                onLongClick = { selectedForAction = item }
                            )
                    ) {
                        Card(
                            shape = RoundedCornerShape(12.dp),
                            elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .aspectRatio(0.72f)
                        ) {
                            if (item.book.coverPath != null) {
                                AsyncImage(
                                    model = File(item.book.coverPath),
                                    contentDescription = item.book.title,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .clip(RoundedCornerShape(12.dp))
                                )
                            } else {
                                Box(
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .padding(12.dp),
                                    contentAlignment = Alignment.BottomStart
                                ) {
                                    Text(
                                        text = item.book.title,
                                        style = MaterialTheme.typography.titleMedium,
                                        maxLines = 3,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }

                        Spacer(Modifier.height(8.dp))
                        Text(
                            text = item.book.title,
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            val percent = item.progress?.progressPercent ?: 0
                            Text(
                                text = "\${if (item.book.isPinned) "置顶 · " else ""}已读 \${percent}%",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
        }
    }

    selectedForAction?.let { target ->
        AlertDialog(
            onDismissRequest = { selectedForAction = null },
            title = { Text(target.book.title) },
            text = { Text("选择要执行的操作") },
            confirmButton = {
                TextButton(
                    onClick = {
                        onTogglePin(target.book.id, !target.book.isPinned)
                        selectedForAction = null
                    }
                ) {
                    Text(if (target.book.isPinned) "取消置顶" else "置顶本书")
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        onDeleteBook(target.book.id)
                        selectedForAction = null
                    }
                ) {
                    Text("移出书架", color = MaterialTheme.colorScheme.error)
                }
            }
        )
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/ui/reader/ReaderScreen.kt',
    module: 'ui',
    language: 'kotlin',
    summary: '极简护眼阅读界面：中央点击呼出菜单、目录抽屉跳转、进度滑块、听书高亮段落与断点续读持久化',
    content: `package com.mosheng.reader.ui.reader

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Headphones
import androidx.compose.material.icons.filled.TextFields
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.NavigationDrawerItem
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mosheng.reader.data.db.ChapterEntity
import com.mosheng.reader.data.prefs.ReaderPreferences
import com.mosheng.reader.data.prefs.ReaderThemeMode
import com.mosheng.reader.ui.theme.readerPaletteFor
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReaderScreen(
    bookTitle: String,
    chapters: List<ChapterEntity>,
    currentChapterIndex: Int,
    initialParagraphIndex: Int,
    initialScrollOffsetPx: Int,
    activeTtsParagraphIndex: Int,
    prefs: ReaderPreferences,
    onBack: () -> Unit,
    onSelectChapter: (Int) -> Unit,
    onSaveProgress: (chapterIndex: Int, paragraphIndex: Int, scrollOffsetPx: Int) -> Unit,
    onUpdateTheme: (ReaderThemeMode) -> Unit,
    onUpdateTypography: (Int, Float, Int) -> Unit,
    onOpenTtsSheet: () -> Unit
) {
    val palette = readerPaletteFor(prefs.theme)
    val drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState(
        initialFirstVisibleItemIndex = initialParagraphIndex,
        initialFirstVisibleItemScrollOffset = initialScrollOffsetPx
    )

    var showOverlayMenu by remember { mutableStateOf(false) }
    var showTypographyPanel by remember { mutableStateOf(false) }

    val currentChapter = chapters.getOrNull(currentChapterIndex)
    val paragraphs = remember(currentChapter) {
        currentChapter?.content
            ?.split('\n')
            ?.map { it.trim() }
            ?.filter { it.isNotEmpty() }
            ?: emptyList()
    }

    // 实时防抖持久化断点续读位置（章节 + 段落索引 + 像素偏移）
    LaunchedEffect(listState, currentChapterIndex) {
        snapshotFlow { listState.firstVisibleItemIndex to listState.firstVisibleItemScrollOffset }
            .debounce(400)
            .collect { (paraIdx, offsetPx) ->
                onSaveProgress(currentChapterIndex, paraIdx, offsetPx)
            }
    }

    // 听书朗读时自动平滑滚动到当前高亮段落
    LaunchedEffect(activeTtsParagraphIndex) {
        if (activeTtsParagraphIndex in paragraphs.indices) {
            listState.animateScrollToItem(activeTtsParagraphIndex)
        }
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet {
                Text(
                    text = "$bookTitle · 目录 (\${chapters.size} 章)",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(20.dp)
                )
                LazyColumn(contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)) {
                    itemsIndexed(chapters) { idx, chapter ->
                        NavigationDrawerItem(
                            label = { Text(chapter.title, maxLines = 1) },
                            selected = idx == currentChapterIndex,
                            onClick = {
                                onSelectChapter(idx)
                                scope.launch {
                                    drawerState.close()
                                    listState.scrollToItem(0)
                                }
                            }
                        )
                    }
                }
            }
        }
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(palette.canvas)
                .clickable(
                    indication = null,
                    interactionSource = remember { MutableInteractionSource() }
                ) {
                    showOverlayMenu = !showOverlayMenu
                    if (!showOverlayMenu) showTypographyPanel = false
                }
        ) {
            LazyColumn(
                state = listState,
                contentPadding = PaddingValues(
                    start = prefs.horizontalMarginDp.dp,
                    end = prefs.horizontalMarginDp.dp,
                    top = 56.dp,
                    bottom = 96.dp
                ),
                verticalArrangement = Arrangement.spacedBy(14.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                item(key = "chapter_header") {
                    Text(
                        text = currentChapter?.title ?: bookTitle,
                        fontSize = (prefs.fontSizeSp + 5).sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.textPrimary,
                        modifier = Modifier.padding(bottom = 12.dp)
                    )
                }

                itemsIndexed(paragraphs) { index, paragraph ->
                    val isSpeaking = index == activeTtsParagraphIndex
                    Text(
                        text = "\u3000\u3000$paragraph",
                        fontSize = prefs.fontSizeSp.sp,
                        lineHeight = (prefs.fontSizeSp * prefs.lineHeightMultiplier).sp,
                        color = palette.textPrimary,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (isSpeaking) palette.highlightParagraph else Color.Transparent)
                            .padding(horizontal = if (isSpeaking) 8.dp else 0.dp, vertical = 4.dp)
                    )
                }
            }

            // 顶部浮动导航栏
            AnimatedVisibility(
                visible = showOverlayMenu,
                modifier = Modifier.align(Alignment.TopCenter)
            ) {
                TopAppBar(
                    title = { Text(currentChapter?.title ?: bookTitle, maxLines = 1) },
                    navigationIcon = {
                        IconButton(onClick = onBack) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "返回书架")
                        }
                    }
                )
            }

            // 底部浮动控制栏（目录 / 进度拖动 / 听书 / 排版主题）
            AnimatedVisibility(
                visible = showOverlayMenu,
                modifier = Modifier.align(Alignment.BottomCenter)
            ) {
                Surface(
                    tonalElevation = 6.dp,
                    shape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        if (chapters.size > 1) {
                            Slider(
                                value = currentChapterIndex.toFloat(),
                                onValueChange = { onSelectChapter(it.toInt()) },
                                valueRange = 0f..(chapters.lastIndex.toFloat())
                            )
                        }

                        if (showTypographyPanel) {
                            Spacer(Modifier.height(8.dp))
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                ReaderThemeMode.entries.forEach { mode ->
                                    val label = when (mode) {
                                        ReaderThemeMode.DAY_WHITE -> "日间白"
                                        ReaderThemeMode.EYE_CARE_PARCHMENT -> "羊皮纸"
                                        ReaderThemeMode.NIGHT_DARK -> "夜间深色"
                                    }
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = if (prefs.theme == mode) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                                        modifier = Modifier
                                            .weight(1f)
                                            .clickable { onUpdateTheme(mode) }
                                    ) {
                                        Text(
                                            text = label,
                                            modifier = Modifier.padding(vertical = 10.dp, horizontal = 12.dp),
                                            style = MaterialTheme.typography.labelLarge
                                        )
                                    }
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                            Text("字号 \${prefs.fontSizeSp}sp · 行距 \${"%.1f".format(prefs.lineHeightMultiplier)}x · 页边距 \${prefs.horizontalMarginDp}dp")
                            Slider(
                                value = prefs.fontSizeSp.toFloat(),
                                onValueChange = {
                                    onUpdateTypography(it.toInt(), prefs.lineHeightMultiplier, prefs.horizontalMarginDp)
                                },
                                valueRange = 14f..26f
                            )
                        }

                        Row(
                            horizontalArrangement = Arrangement.SpaceEvenly,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            IconButton(onClick = { scope.launch { drawerState.open() } }) {
                                Icon(Icons.AutoMirrored.Filled.List, contentDescription = "目录")
                            }
                            IconButton(onClick = { onOpenTtsSheet() }) {
                                Icon(Icons.Default.Headphones, contentDescription = "微软神经语音听书")
                            }
                            IconButton(onClick = { showTypographyPanel = !showTypographyPanel }) {
                                Icon(Icons.Default.TextFields, contentDescription = "排版与主题")
                            }
                        }
                    }
                }
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/ui/tts/TtsPlayerSheet.kt',
    module: 'ui',
    language: 'kotlin',
    summary: '微软神经语音听书控制面板：5款中文音色切换、0.5x~2.0x 语速与 15/30/60 分钟定时关闭',
    content: `package com.mosheng.reader.ui.tts

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mosheng.reader.tts.AudiobookPlaybackState
import com.mosheng.reader.tts.TtsVoice

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TtsPlayerSheet(
    state: AudiobookPlaybackState,
    selectedVoiceId: String,
    speed: Float,
    sleepTimerMinutes: Int,
    onSelectVoice: (TtsVoice) -> Unit,
    onChangeSpeed: (Float) -> Unit,
    onSelectSleepTimer: (Int) -> Unit,
    onTogglePlay: () -> Unit,
    onStop: () -> Unit,
    onDismiss: () -> Unit
) {
    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Text(
                text = "微软神经语音听书",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.SemiBold
            )

            // 5 款内置微软神经语音切换
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                TtsVoice.entries.forEach { voice ->
                    val selected = voice.shortName == selectedVoiceId
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onSelectVoice(voice) }
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)
                        ) {
                            Text("\${voice.displayName} · \${voice.description}", fontWeight = FontWeight.Medium)
                            Text(voice.shortName, style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
            }

            // 语速控制 0.5x ~ 2.0x
            Column {
                Text("朗读语速：\${"%.2f".format(speed)}x")
                Slider(
                    value = speed,
                    onValueChange = onChangeSpeed,
                    valueRange = 0.5f..2.0f,
                    steps = 5
                )
            }

            // 定时关闭 15 / 30 / 60 分钟
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                listOf(0 to "不定时", 15 to "15分钟", 30 to "30分钟", 60 to "60分钟").forEach { (mins, label) ->
                    val active = sleepTimerMinutes == mins
                    OutlinedButton(
                        onClick = { onSelectSleepTimer(mins) },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(if (active) "✓ $label" else label, maxLines = 1)
                    }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
                Button(onClick = onTogglePlay, modifier = Modifier.weight(1f)) {
                    Text(if (state.isPlaying) "暂停朗读" else "开始听书")
                }
                OutlinedButton(onClick = onStop, modifier = Modifier.weight(1f)) {
                    Text("停止听书")
                }
            }

            Spacer(Modifier.height(16.dp))
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/mosheng/reader/MainActivity.kt',
    module: 'ui',
    language: 'kotlin',
    summary: '应用入口 Activity：串联 Room、DataStore、ChapterParserService、EPUB 解析器与后台听书服务',
    content: `package com.mosheng.reader

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.documentfile.provider.DocumentFile
import com.mosheng.reader.data.db.AppDatabase
import com.mosheng.reader.data.db.BookEntity
import com.mosheng.reader.data.db.ChapterEntity
import com.mosheng.reader.data.db.ReadingProgressEntity
import com.mosheng.reader.data.prefs.ReaderPreferences
import com.mosheng.reader.data.prefs.ReaderPreferencesRepository
import com.mosheng.reader.parser.ChapterParserService
import com.mosheng.reader.parser.CharsetDetector
import com.mosheng.reader.parser.EpubBookParser
import com.mosheng.reader.tts.AudiobookService
import com.mosheng.reader.ui.bookshelf.BookshelfScreen
import com.mosheng.reader.ui.reader.ReaderScreen
import com.mosheng.reader.ui.theme.MoShengTheme
import com.mosheng.reader.ui.tts.TtsPlayerSheet
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID

class MainActivity : ComponentActivity() {

    private val chapterParserService = ChapterParserService()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val db = AppDatabase.getInstance(this)
        val dao = db.bookDao()
        val prefsRepo = ReaderPreferencesRepository(this)
        val epubParser = EpubBookParser(this)

        setContent {
            val prefs by prefsRepo.preferencesFlow.collectAsState(initial = ReaderPreferences())
            val books by dao.observeBookshelf().collectAsState(initial = emptyList())
            val ttsState by AudiobookService.playbackState.collectAsState()
            val scope = rememberCoroutineScope()

            var openBookId by remember { mutableStateOf<String?>(null) }
            var currentChapters by remember { mutableStateOf<List<ChapterEntity>>(emptyList()) }
            var currentChapterIndex by remember { mutableIntStateOf(0) }
            var savedParagraphIndex by remember { mutableIntStateOf(0) }
            var savedScrollOffset by remember { mutableIntStateOf(0) }
            var showTtsSheet by remember { mutableStateOf(false) }

            suspend fun importSingleUri(uri: Uri) = withContext(Dispatchers.IO) {
                val fileName = resolveFileName(uri) ?: "未命名书籍.txt"
                val bookId = UUID.randomUUID().toString()
                if (fileName.endsWith(".epub", ignoreCase = true)) {
                    val parsed = epubParser.parse(uri, bookId, fileName)
                    val totalChars = parsed.chapters.sumOf { it.content.length }
                    dao.upsertBook(
                        BookEntity(
                            id = bookId,
                            title = parsed.title,
                            author = parsed.author,
                            format = "EPUB",
                            sourceUri = uri.toString(),
                            localTextPath = null,
                            coverPath = parsed.coverFilePath,
                            encoding = "UTF-8",
                            totalChars = totalChars
                        )
                    )
                    dao.insertChapters(
                        parsed.chapters.map { ch ->
                            ChapterEntity(
                                bookId = bookId,
                                chapterIndex = ch.index,
                                title = ch.title,
                                startCharIndex = ch.startCharIndex,
                                endCharIndex = ch.endCharIndex,
                                content = ch.content
                            )
                        }
                    )
                } else {
                    val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: return@withContext
                    val decoded = CharsetDetector.decodeBytes(bytes)
                    val markers = chapterParserService.parseChapters(decoded.text, fileName.removeSuffix(".txt"))
                    dao.upsertBook(
                        BookEntity(
                            id = bookId,
                            title = fileName.removeSuffix(".txt"),
                            author = "本地导入",
                            format = "TXT",
                            sourceUri = uri.toString(),
                            localTextPath = null,
                            coverPath = null,
                            encoding = decoded.charsetName,
                            totalChars = decoded.text.length
                        )
                    )
                    dao.insertChapters(
                        markers.map { marker ->
                            val paragraphs = chapterParserService.extractChapterParagraphs(decoded.text, marker)
                            ChapterEntity(
                                bookId = bookId,
                                chapterIndex = marker.index,
                                title = marker.title,
                                startCharIndex = marker.startCharIndex,
                                endCharIndex = marker.endCharIndex,
                                content = paragraphs.joinToString("\n")
                            )
                        }
                    )
                }
            }

            LaunchedEffect(openBookId) {
                val id = openBookId ?: return@LaunchedEffect
                currentChapters = dao.getChaptersForBook(id)
                val progress = dao.getProgress(id)
                currentChapterIndex = progress?.chapterIndex ?: 0
                savedParagraphIndex = progress?.paragraphIndex ?: 0
                savedScrollOffset = progress?.scrollOffsetPx ?: 0
                dao.touchLastRead(id)
            }

            MoShengTheme(themeMode = prefs.theme) {
                val activeBook = books.firstOrNull { it.book.id == openBookId }?.book
                if (openBookId == null || activeBook == null) {
                    BookshelfScreen(
                        books = books,
                        onImportFiles = { uris ->
                            scope.launch { uris.forEach { importSingleUri(it) } }
                        },
                        onScanFolder = { treeUri ->
                            scope.launch(Dispatchers.IO) {
                                val root = DocumentFile.fromTreeUri(this@MainActivity, treeUri)
                                root?.listFiles()
                                    ?.filter { file ->
                                        val name = file.name?.lowercase() ?: ""
                                        name.endsWith(".txt") || name.endsWith(".epub")
                                    }
                                    ?.forEach { file -> importSingleUri(file.uri) }
                            }
                        },
                        onOpenBook = { openBookId = it },
                        onTogglePin = { id, pin -> scope.launch { dao.setPinned(id, pin) } },
                        onDeleteBook = { id -> scope.launch { dao.deleteBookById(id) } }
                    )
                } else {
                    ReaderScreen(
                        bookTitle = activeBook.title,
                        chapters = currentChapters,
                        currentChapterIndex = currentChapterIndex,
                        initialParagraphIndex = savedParagraphIndex,
                        initialScrollOffsetPx = savedScrollOffset,
                        activeTtsParagraphIndex = if (ttsState.bookId == activeBook.id && ttsState.chapterIndex == currentChapterIndex) {
                            ttsState.activeParagraphIndex
                        } else -1,
                        prefs = prefs,
                        onBack = { openBookId = null },
                        onSelectChapter = { currentChapterIndex = it },
                        onSaveProgress = { chIdx, paraIdx, scrollPx ->
                            scope.launch {
                                val percent = if (currentChapters.isEmpty()) 0 else {
                                    (((chIdx + 1).toFloat() / currentChapters.size) * 100).toInt().coerceIn(0, 100)
                                }
                                dao.upsertProgress(
                                    ReadingProgressEntity(
                                        bookId = activeBook.id,
                                        chapterIndex = chIdx,
                                        paragraphIndex = paraIdx,
                                        charOffset = currentChapters.getOrNull(chIdx)?.startCharIndex ?: 0,
                                        scrollOffsetPx = scrollPx,
                                        progressPercent = percent
                                    )
                                )
                            }
                        },
                        onUpdateTheme = { scope.launch { prefsRepo.updateTheme(it) } },
                        onUpdateTypography = { size, line, margin ->
                            scope.launch { prefsRepo.updateTypography(size, line, margin) }
                        },
                        onOpenTtsSheet = { showTtsSheet = true }
                    )

                    if (showTtsSheet) {
                        TtsPlayerSheet(
                            state = ttsState,
                            selectedVoiceId = prefs.ttsVoiceId,
                            speed = prefs.ttsSpeed,
                            sleepTimerMinutes = prefs.ttsSleepTimerMinutes,
                            onSelectVoice = { voice ->
                                scope.launch {
                                    prefsRepo.updateTtsConfig(voice.shortName, prefs.ttsSpeed, prefs.ttsSleepTimerMinutes)
                                }
                            },
                            onChangeSpeed = { newSpeed ->
                                scope.launch {
                                    prefsRepo.updateTtsConfig(prefs.ttsVoiceId, newSpeed, prefs.ttsSleepTimerMinutes)
                                }
                            },
                            onSelectSleepTimer = { mins ->
                                scope.launch {
                                    prefsRepo.updateTtsConfig(prefs.ttsVoiceId, prefs.ttsSpeed, mins)
                                }
                                AudiobookService.activeInstance?.setSleepTimer(mins)
                            },
                            onTogglePlay = {
                                val chapter = currentChapters.getOrNull(currentChapterIndex) ?: return@TtsPlayerSheet
                                ContextCompat.startForegroundService(
                                    this@MainActivity,
                                    Intent(this@MainActivity, AudiobookService::class.java)
                                )
                                val svc = AudiobookService.activeInstance
                                if (ttsState.isPlaying) {
                                    svc?.togglePlayPause()
                                } else {
                                    svc?.startChapterPlayback(
                                        bookId = activeBook.id,
                                        bookTitle = activeBook.title,
                                        chapterIndex = currentChapterIndex,
                                        chapterTitle = chapter.title,
                                        chapterParagraphs = chapter.content.split('\n').filter { it.isNotBlank() },
                                        startParagraphIndex = 0,
                                        voiceId = prefs.ttsVoiceId,
                                        speed = prefs.ttsSpeed,
                                        useAzureApi = prefs.useAzureApi,
                                        azureApiKey = prefs.azureApiKey,
                                        azureApiRegion = prefs.azureRegion,
                                        onFinishChapter = {
                                            if (currentChapterIndex + 1 < currentChapters.size) {
                                                currentChapterIndex += 1
                                            }
                                        }
                                    )
                                }
                            },
                            onStop = { AudiobookService.activeInstance?.stopPlayback() },
                            onDismiss = { showTtsSheet = false }
                        )
                    }
                }
            }
        }
    }

    private fun resolveFileName(uri: Uri): String? {
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) return cursor.getString(0)
        }
        return uri.lastPathSegment
    }
}
`,
  },
];
