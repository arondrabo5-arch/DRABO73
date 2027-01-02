import fs from 'node:fs';
import { ANDROID_FILES, type AndroidFile } from '../src/androidFilesData.ts';

const updated: Record<string, AndroidFile> = { ...ANDROID_FILES };

function putFile(path: string, content: string, language: string) {
  updated[path] = {
    path,
    content,
    language,
    description: `Fichier Android DRABO73 VIP PRONOS V4.0.7 (${path})`
  };
}

// 1. Add TeamIntelOcrExtraction model to TeamIntelligenceModels.kt
{
  const p = 'app/src/main/java/com/drabo73/vip/pronos/data/model/TeamIntelligenceModels.kt';
  let c = updated[p].content;
  if (!c.includes('data class TeamIntelOcrExtraction')) {
    const modelAdd = `
data class TeamIntelOcrExtraction(
    val isFootballMatch: Boolean,
    val homeTeam: String?,
    val awayTeam: String?,
    val competition: String?,
    val competitionCodeHint: String?,
    val visibleScore: String?,
    val certainty: String,
    val confidencePct: Int,
    val warnings: List<String>,
    val model: String?,
    val fromCache: Boolean
)
`;
    c = c + modelAdd;
    putFile(p, c, 'kotlin');
  }
}

// 2. Add extractTeamsFromScreenshot() to TeamIntelligenceRepository.kt
{
  const p = 'app/src/main/java/com/drabo73/vip/pronos/data/repository/TeamIntelligenceRepository.kt';
  let c = updated[p].content;
  if (!c.includes('suspend fun extractTeamsFromScreenshot')) {
    c = c.replace(
      'import com.drabo73.vip.pronos.data.model.TeamIntelApiResult',
      'import com.drabo73.vip.pronos.data.model.TeamIntelApiResult\nimport com.drabo73.vip.pronos.data.model.TeamIntelOcrExtraction'
    );
    const methodCode = `
    suspend fun extractTeamsFromScreenshot(
        imageBase64: String,
        mimeType: String = "image/jpeg",
        forceRefresh: Boolean = false
    ): TeamIntelApiResult<TeamIntelOcrExtraction> = withContext(Dispatchers.IO) {
        if (imageBase64.isBlank()) {
            return@withContext TeamIntelApiResult(success = false, errorMessage = "Image vide ou illisible.")
        }
        if (imageBase64.length > 6_000_000) {
            return@withContext TeamIntelApiResult(success = false, errorMessage = "Image trop volumineuse. Choisissez une capture plus légère.")
        }
        try {
            val payload = JsonObject().apply {
                addProperty("imageBase64", imageBase64)
                addProperty("mimeType", mimeType)
                addProperty("autoAnalyze", false)
                addProperty("forceRefresh", forceRefresh)
            }
            val reply = executeRequest(
                urlStr = "\${baseUrl()}/api/analyses/screenshot",
                method = "POST",
                jsonBody = payload.toString()
            )
            if (reply.code == 429) {
                val waitSec = if (reply.retryAfterSeconds > 0) reply.retryAfterSeconds else 30
                return@withContext TeamIntelApiResult(
                    success = false,
                    retryAfterSeconds = waitSec,
                    errorMessage = "Quota OCR temporairement atteint. Réessayez dans \${waitSec}s ou saisissez les équipes manuellement."
                )
            }
            val json = SafeJson.parseObject(reply.body)
                ?: return@withContext TeamIntelApiResult(
                    success = false,
                    errorMessage = "Réponse OCR invalide depuis Render (HTTP \${reply.code})."
                )
            if (reply.code !in 200..299 || json.safeBool("success") == false) {
                return@withContext TeamIntelApiResult(
                    success = false,
                    errorMessage = json.safeStr("message") ?: "Lecture OCR impossible (HTTP \${reply.code})."
                )
            }
            val ext = json.safeObj("extracted")
                ?: return@withContext TeamIntelApiResult(
                    success = false,
                    errorMessage = "Aucune équipe détectée sur cette capture."
                )
            val result = TeamIntelOcrExtraction(
                isFootballMatch = ext.safeBool("isFootballMatch") == true,
                homeTeam = ext.safeStr("homeTeam")?.trim()?.takeIf { it.isNotEmpty() },
                awayTeam = ext.safeStr("awayTeam")?.trim()?.takeIf { it.isNotEmpty() },
                competition = ext.safeStr("competition")?.trim()?.takeIf { it.isNotEmpty() },
                competitionCodeHint = ext.safeStr("competitionCodeHint")?.trim()?.uppercase()?.takeIf { it.isNotEmpty() },
                visibleScore = ext.safeStr("visibleScore")?.trim()?.takeIf { it.isNotEmpty() },
                certainty = ext.safeStr("homeAwayCertainty")?.trim()?.uppercase() ?: "LOW",
                confidencePct = ext.safeInt("extractionConfidencePct") ?: 0,
                warnings = parseStringList(ext.safeArr("warnings")),
                model = json.safeStr("model"),
                fromCache = json.safeBool("fromCache") == true
            )
            TeamIntelApiResult(success = true, data = result)
        } catch (e: Exception) {
            TeamIntelApiResult(success = false, errorMessage = formatNetworkError(e))
        }
    }
`;
    const lastBrace = c.lastIndexOf('}');
    if (lastBrace === -1) throw new Error('TeamIntelligenceRepository.kt closing brace missing');
    c = c.slice(0, lastBrace) + methodCode + '}\n';
    putFile(p, c, 'kotlin');
  }
}

// 3. Add « IMPORTER UNE CAPTURE » OCR card inside fragment_team_intelligence.xml
{
  const p = 'app/src/main/res/layout/fragment_team_intelligence.xml';
  let c = updated[p].content;
  if (!c.includes('btnIntelImportScreenshot')) {
    const target = '            <!-- Sélection des 2 équipes & recherche Render -->';
    if (!c.includes(target)) throw new Error('fragment_team_intelligence.xml anchor missing');
    const ocrCard = `            <!-- ANALYSE PAR CAPTURE D'ÉCRAN (OCR Render réutilisé) -->
            <LinearLayout
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="12dp"
                android:background="@drawable/bg_card_luxury"
                android:orientation="vertical"
                android:padding="14dp">

                <TextView
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:fontFamily="sans-serif-black"
                    android:text="ANALYSE PAR CAPTURE D'ÉCRAN (OCR)"
                    android:textColor="@color/gold_bright"
                    android:textSize="11.5sp" />

                <TextView
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="2dp"
                    android:text="Sélectionnez une capture de match (galerie ou photo) pour identifier automatiquement les deux équipes via Render."
                    android:textColor="@color/text_secondary"
                    android:textSize="10.5sp" />

                <LinearLayout
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="10dp"
                    android:orientation="horizontal">

                    <androidx.appcompat.widget.AppCompatButton
                        android:id="@+id/btnIntelImportScreenshot"
                        android:layout_width="0dp"
                        android:layout_height="42dp"
                        android:layout_weight="1"
                        android:background="@drawable/bg_gold_gradient"
                        android:text="📷 IMPORTER UNE CAPTURE"
                        android:textAllCaps="false"
                        android:textColor="#000000"
                        android:textSize="11.5sp"
                        android:textStyle="bold" />

                    <androidx.appcompat.widget.AppCompatButton
                        android:id="@+id/btnIntelRetryOcr"
                        android:layout_width="wrap_content"
                        android:layout_height="42dp"
                        android:layout_marginStart="8dp"
                        android:background="@drawable/bg_vip_badge"
                        android:paddingHorizontal="12dp"
                        android:text="Relancer OCR"
                        android:textAllCaps="false"
                        android:textColor="@color/gold_bright"
                        android:textSize="10.5sp"
                        android:textStyle="bold"
                        android:visibility="gone" />
                </LinearLayout>

                <LinearLayout
                    android:id="@+id/llIntelOcrPreviewRow"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="10dp"
                    android:gravity="center_vertical"
                    android:orientation="horizontal"
                    android:visibility="gone">

                    <ImageView
                        android:id="@+id/ivIntelOcrPreview"
                        android:layout_width="56dp"
                        android:layout_height="56dp"
                        android:contentDescription="Aperçu capture d'écran"
                        android:scaleType="centerCrop" />

                    <TextView
                        android:id="@+id/tvIntelOcrStatus"
                        android:layout_width="0dp"
                        android:layout_height="wrap_content"
                        android:layout_marginStart="10dp"
                        android:layout_weight="1"
                        android:lineSpacingExtra="2dp"
                        android:textColor="@color/gold_light"
                        android:textSize="10.5sp" />
                </LinearLayout>
            </LinearLayout>

`;
    c = c.replace(target, ocrCard + target);
    putFile(p, c, 'xml');
  }
}

// 4. Wire Gallery/Camera picker + OCR + confirmation dialog inside TeamIntelligenceFragment.kt
{
  const p = 'app/src/main/java/com/drabo73/vip/pronos/ui/teamintel/TeamIntelligenceFragment.kt';
  let c = updated[p].content;
  if (!c.includes('btnIntelImportScreenshot')) {
    c = c.replace(
      'import android.content.Intent',
      'import android.content.Intent\nimport android.graphics.Bitmap\nimport android.graphics.BitmapFactory\nimport android.util.Base64\nimport androidx.activity.result.contract.ActivityResultContracts\nimport java.io.ByteArrayOutputStream\nimport kotlinx.coroutines.Dispatchers\nimport kotlinx.coroutines.withContext'
    );
    c = c.replace(
      '    private var showAllAwayMatches = false',
      `    private var showAllAwayMatches = false
    private var lastOcrBase64: String? = null
    private var lastOcrBitmap: Bitmap? = null

    private val pickImageLauncher = registerForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            processPickedImageUri(uri)
        }
    }

    private val takePhotoLauncher = registerForActivityResult(ActivityResultContracts.TakePicturePreview()) { bitmap: Bitmap? ->
        if (bitmap != null) {
            processPickedBitmap(bitmap)
        }
    }`
    );
    c = c.replace(
      '        binding.btnIntelSearchHome.setOnClickListener {',
      `        binding.btnIntelImportScreenshot.setOnClickListener {
            openCaptureSourceChooser()
        }
        binding.btnIntelRetryOcr.setOnClickListener {
            val cached = lastOcrBase64
            if (!cached.isNullOrBlank()) {
                runOcrExtraction(cached, forceRefresh = true)
            } else {
                openCaptureSourceChooser()
            }
        }
        binding.btnIntelSearchHome.setOnClickListener {`
    );

    const ocrMethods = `
    private fun openCaptureSourceChooser() {
        val choices = arrayOf(
            "Galerie / Captures d'écran",
            "Prendre une photo (caméra)"
        )
        AlertDialog.Builder(requireContext(), R.style.Theme_Drabo73VipPronos_Dialog)
            .setTitle("IMPORTER UNE CAPTURE")
            .setItems(choices) { _, which ->
                try {
                    if (which == 0) {
                        pickImageLauncher.launch("image/*")
                    } else {
                        takePhotoLauncher.launch(null)
                    }
                } catch (_: Exception) {
                    showNotice("⚠️ Impossible d'ouvrir la galerie ou la caméra sur cet appareil.")
                }
            }
            .setNegativeButton("Annuler", null)
            .show()
    }

    private fun processPickedImageUri(uri: Uri) {
        val b = _binding ?: return
        b.progressIntel.visibility = View.VISIBLE
        b.tvIntelOcrStatus.text = "Préparation de l'image..."
        b.llIntelOcrPreviewRow.visibility = View.VISIBLE
        viewLifecycleOwner.lifecycleScope.launch {
            val encoded = withContext(Dispatchers.IO) {
                try {
                    val stream = requireContext().contentResolver.openInputStream(uri) ?: return@withContext null
                    val raw = stream.use { BitmapFactory.decodeStream(it) } ?: return@withContext null
                    encodeBitmapToJpegBase64(raw)
                } catch (_: Exception) {
                    null
                }
            }
            if (!isAdded || _binding == null) return@launch
            if (encoded == null) {
                binding.progressIntel.visibility = View.GONE
                binding.tvIntelOcrStatus.text = "Image invalide ou illisible."
                showNotice("❌ Impossible de lire l'image sélectionnée.")
                return@launch
            }
            lastOcrBitmap = encoded.first
            lastOcrBase64 = encoded.second
            binding.ivIntelOcrPreview.setImageBitmap(encoded.first)
            binding.btnIntelRetryOcr.visibility = View.VISIBLE
            runOcrExtraction(encoded.second, forceRefresh = false)
        }
    }

    private fun processPickedBitmap(bitmap: Bitmap) {
        val b = _binding ?: return
        b.progressIntel.visibility = View.VISIBLE
        b.tvIntelOcrStatus.text = "Préparation de la capture..."
        b.llIntelOcrPreviewRow.visibility = View.VISIBLE
        viewLifecycleOwner.lifecycleScope.launch {
            val encoded = withContext(Dispatchers.IO) { encodeBitmapToJpegBase64(bitmap) }
            if (!isAdded || _binding == null) return@launch
            lastOcrBitmap = encoded.first
            lastOcrBase64 = encoded.second
            binding.ivIntelOcrPreview.setImageBitmap(encoded.first)
            binding.btnIntelRetryOcr.visibility = View.VISIBLE
            runOcrExtraction(encoded.second, forceRefresh = false)
        }
    }

    private fun encodeBitmapToJpegBase64(src: Bitmap): Pair<Bitmap, String> {
        val maxDim = 1280
        val w = src.width
        val h = src.height
        val resized = if (w > maxDim || h > maxDim) {
            val ratio = minOf(maxDim.toFloat() / w, maxDim.toFloat() / h)
            Bitmap.createScaledBitmap(
                src,
                maxOf(1, (w * ratio).toInt()),
                maxOf(1, (h * ratio).toInt()),
                true
            )
        } else {
            src
        }
        val out = ByteArrayOutputStream()
        resized.compress(Bitmap.CompressFormat.JPEG, 82, out)
        val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        return Pair(resized, b64)
    }

    private fun runOcrExtraction(imageBase64: String, forceRefresh: Boolean) {
        val b = _binding ?: return
        b.progressIntel.visibility = View.VISIBLE
        b.btnIntelImportScreenshot.isEnabled = false
        b.btnIntelRetryOcr.isEnabled = false
        b.tvIntelOcrStatus.text = "Lecture OCR sur le serveur Render..."
        b.llIntelOcrPreviewRow.visibility = View.VISIBLE

        viewLifecycleOwner.lifecycleScope.launch {
            val res = repository.extractTeamsFromScreenshot(
                imageBase64 = imageBase64,
                mimeType = "image/jpeg",
                forceRefresh = forceRefresh
            )
            if (!isAdded || _binding == null) return@launch
            binding.progressIntel.visibility = View.GONE
            binding.btnIntelImportScreenshot.isEnabled = true
            binding.btnIntelRetryOcr.isEnabled = true

            if (!res.success || res.data == null) {
                binding.tvIntelOcrStatus.text = "OCR indisponible : \${res.errorMessage ?: "erreur"}"
                showNotice("⚠️ \${res.errorMessage ?: "Impossible d'identifier les équipes. Saisissez-les manuellement."}")
                return@launch
            }
            val ext = res.data
            val hRaw = ext.homeTeam
            val aRaw = ext.awayTeam
            if (!ext.isFootballMatch || hRaw.isNullOrBlank() || aRaw.isNullOrBlank()) {
                binding.tvIntelOcrStatus.text = "Équipes non lisibles avec certitude."
                showNotice("⚠️ Les deux équipes n'ont pas pu être reconnues clairement. Importez une capture plus nette ou saisissez-les manuellement.")
                return@launch
            }

            // Pré-remplir les noms OCR et tenter la résolution officielle football-data.org V4
            suppressTextReset = true
            binding.etIntelHomeTeam.setText(hRaw)
            binding.etIntelAwayTeam.setText(aRaw)
            suppressTextReset = false
            selectedHomeId = null
            selectedAwayId = null

            val hSearch = repository.searchTeams(hRaw, forceRefresh = false)
            val aSearch = repository.searchTeams(aRaw, forceRefresh = false)
            if (!isAdded || _binding == null) return@launch

            val hMatch = hSearch.data?.firstOrNull { it.sourceKind == "AUTO" && (it.id ?: 0L) > 0L }
            val aMatch = aSearch.data?.firstOrNull { it.sourceKind == "AUTO" && (it.id ?: 0L) > 0L }

            val finalHomeName = hMatch?.name ?: hRaw
            val finalAwayName = aMatch?.name ?: aRaw
            val finalComp = ext.competitionCodeHint ?: hMatch?.competitionCode ?: aMatch?.competitionCode

            suppressTextReset = true
            binding.etIntelHomeTeam.setText(finalHomeName)
            binding.etIntelAwayTeam.setText(finalAwayName)
            suppressTextReset = false
            selectedHomeId = hMatch?.id
            selectedAwayId = aMatch?.id
            if (!finalComp.isNullOrBlank()) {
                val idx = competitions.indexOfFirst { it.first.equals(finalComp, ignoreCase = true) }
                if (idx >= 0) binding.spinnerIntelCompetition.setSelection(idx)
            }
            updateSelectionHint()

            val certaintyFr = when (ext.certainty) {
                "HIGH" -> "ÉLEVÉE"
                "MEDIUM" -> "MOYENNE"
                else -> "FAIBLE"
            }
            val scoreInfo = ext.visibleScore ?: "NON DISPONIBLES"
            val compInfo = ext.competition ?: "NON DISPONIBLES"
            val cacheTag = if (ext.fromCache) " • cache" else ""
            binding.tvIntelOcrStatus.text =
                "\$finalHomeName vs \$finalAwayName\\nCertitude : \$certaintyFr (\${ext.confidencePct}%)\$cacheTag\\nComp : \$compInfo • Score : \$scoreInfo"

            val needsConfirmation = ext.certainty != "HIGH" || ext.confidencePct < 80 || selectedHomeId == null || selectedAwayId == null
            if (needsConfirmation) {
                AlertDialog.Builder(requireContext(), R.style.Theme_Drabo73VipPronos_Dialog)
                    .setTitle("Confirmer les équipes détectées")
                    .setMessage(
                        "Équipe domicile : \$finalHomeName\\n" +
                        "Équipe extérieur : \$finalAwayName\\n" +
                        "Certitude OCR : \$certaintyFr (\${ext.confidencePct}%)\\n\\n" +
                        "Souhaitez-vous lancer l'analyse comparative réelle ?"
                    )
                    .setPositiveButton("Confirmer & Analyser") { _, _ ->
                        runComparison(forceRefresh = false)
                    }
                    .setNegativeButton("Corriger manuellement", null)
                    .show()
            } else {
                runComparison(forceRefresh = false)
            }
        }
    }
`;
    const endMarker = '    override fun onDestroyView() {';
    if (!c.includes(endMarker)) throw new Error('TeamIntelligenceFragment.kt onDestroyView missing');
    c = c.replace(endMarker, ocrMethods + '\n' + endMarker);
    c = c.replace(
      '        _binding = null',
      '        lastOcrBitmap = null\n        _binding = null'
    );
    // Use NON DISPONIBLES label explicitly when missing in TeamIntelligenceFragment
    c = c.replaceAll('"INDISPONIBLE — aucune confrontation directe vérifiée', '"NON DISPONIBLES — aucune confrontation directe vérifiée');
    c = c.replaceAll('"INDISPONIBLE — aucun match récent vérifié."', '"NON DISPONIBLES — aucun match récent vérifié."');
    putFile(p, c, 'kotlin');
  }
}

const sorted: Record<string, AndroidFile> = {};
for (const k of Object.keys(updated).sort()) {
  sorted[k] = updated[k];
}

const out = `// AUTO-GENERATED from public/DRABO73-ANDROID-V4.0.7.zip

export interface AndroidFile {
  path: string;
  content: string;
  language: string;
  description: string;
}

export const ANDROID_FILES: Record<string, AndroidFile> = ${JSON.stringify(sorted, null, 2)};
`;

fs.writeFileSync('src/androidFilesData.ts', out, 'utf8');
console.log('ANDROID_TI_OCR_UPDATED_TOTAL_FILES:', Object.keys(sorted).length);
