package com.manidigit.yadin.data.sync

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.manidigit.yadin.data.local.dao.SyncDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.SyncOutboxEntity
import com.manidigit.yadin.data.remote.SimpleJson
import com.manidigit.yadin.data.remote.SimpleJson.str
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CloudSyncOutboxIsolationTest {

    private lateinit var context: Context
    private lateinit var db: YadinDatabase
    private lateinit var syncDao: SyncDao

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        db = Room.inMemoryDatabaseBuilder(context, YadinDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        syncDao = db.syncDao()
    }

    @After
    fun tearDown() {
        db.close()
    }

    @Test
    fun `outbox queries, coalescing, guest adoption, and account clear strictly isolate userId`() = runBlocking {
        var activeUser = ""
        val recorder = SyncOutboxRecorder(syncDao) { activeUser }

        // Guest offline edit before login is stored with empty userId
        recorder.recordSetting("theme", "DARK")
        assertEquals(1, syncDao.getPendingCount(""))
        assertEquals(0, syncDao.getPendingCount("user-a"))

        // User A claims guest items without touching User B items inserted directly
        syncDao.insertOutboxItem(
            SyncOutboxEntity(
                userId = "user-b",
                operationId = "op-b-1",
                entityType = SyncPayloadBuilder.ENTITY_USER_SETTING,
                entityId = "theme",
                operation = "upsert",
                payloadJson = "{\"key\":\"theme\",\"value\":\"LIGHT\"}"
            )
        )

        val claimed = syncDao.claimGuestOutboxItems("user-a")
        assertEquals(1, claimed)
        assertEquals(0, syncDao.getPendingCount(""))
        assertEquals(1, syncDao.getPendingCount("user-a"))
        assertEquals(1, syncDao.getPendingCount("user-b"))

        // Active User A coalescing replaces only User A's row, leaving User B intact
        activeUser = "user-a"
        recorder.recordSetting("theme", "SYSTEM")
        assertEquals(1, syncDao.getPendingCount("user-a"))
        assertEquals(1, syncDao.getPendingCount("user-b"))
        assertEquals("SYSTEM", SimpleJson.parseObject(syncDao.getPendingBatch("user-a", 10).single().payloadJson).str("value"))
        assertEquals("LIGHT", SimpleJson.parseObject(syncDao.getPendingBatch("user-b", 10).single().payloadJson).str("value"))

        // Flow reflects scoped counts accurately
        assertEquals(1, syncDao.getPendingCountFlow("user-a").first())
        assertEquals(1, syncDao.getPendingCountFlow("user-b").first())

        // Clearing other accounts on switch removes User A without deleting User B's rows
        syncDao.clearOutboxForOtherUsers("user-b")
        assertEquals(0, syncDao.getPendingCount("user-a"))
        assertEquals(1, syncDao.getPendingCount("user-b"))

        // Logout clears User B cleanly
        syncDao.clearOutboxForUser("user-b")
        assertEquals(0, syncDao.getPendingCount("user-b"))
    }

    @Test
    fun `CloudSyncSummary accurately marks partial sync when pending rows remain`() {
        val complete = CloudSyncSummary(pushedCount = 5, pulledCount = 2, syncedAtIso = "2026-12-27", remainingPendingCount = 0)
        assertFalse(complete.isPartial)

        val partial = CloudSyncSummary(pushedCount = 150, pulledCount = 0, syncedAtIso = "2026-12-27", remainingPendingCount = 42)
        assertTrue(partial.isPartial)
    }
}
