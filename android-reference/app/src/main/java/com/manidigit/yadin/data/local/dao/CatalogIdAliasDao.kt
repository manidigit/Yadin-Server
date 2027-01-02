package com.manidigit.yadin.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.manidigit.yadin.data.local.entity.CatalogIdAliasEntity

@Dao
interface CatalogIdAliasDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(aliases: List<CatalogIdAliasEntity>)

    @Query("SELECT * FROM catalog_id_aliases")
    suspend fun getAll(): List<CatalogIdAliasEntity>

    @Query("SELECT canonicalId FROM catalog_id_aliases WHERE legacyId = :legacyId LIMIT 1")
    suspend fun resolveCanonicalId(legacyId: String): String?

    @Query("SELECT COUNT(*) FROM catalog_id_aliases")
    suspend fun count(): Int
}
