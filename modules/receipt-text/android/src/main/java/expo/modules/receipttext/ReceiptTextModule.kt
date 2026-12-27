package expo.modules.receipttext

import android.content.Context
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Lee el texto de una foto en el teléfono. Devuelve cada línea con su sitio; qué significa lo decide la app. */
class ReceiptTextModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("ReceiptText")

    AsyncFunction("read") { uri: String, promise: Promise ->
      val image = try {
        InputImage.fromFilePath(context, Uri.parse(uri))
      } catch (e: Exception) {
        promise.reject(CodedException("ERR_RECEIPT_IMAGE", "No se pudo abrir la foto", e))
        return@AsyncFunction
      }
      val reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      reader.process(image)
        .addOnSuccessListener { text ->
          val lines = text.textBlocks.flatMap { it.lines }.mapNotNull { line ->
            line.boundingBox?.let { box ->
              mapOf(
                "text" to line.text,
                "x" to box.left,
                "y" to box.top,
                "width" to box.width(),
                "height" to box.height(),
                "angle" to line.angle,
              )
            }
          }
          promise.resolve(mapOf("width" to image.width, "height" to image.height, "lines" to lines))
        }
        .addOnFailureListener { promise.reject(CodedException("ERR_RECEIPT_READ", "No se pudo leer la foto", it)) }
        .addOnCompleteListener { reader.close() }
    }
  }
}
