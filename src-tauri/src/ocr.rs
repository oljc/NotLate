use ocrs::{ImageSource, OcrEngine, OcrEngineParams};
use rten::Model;
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
    time::Instant,
};

const MAX_BYTES: usize = 256 * 1024;
static ENGINE: Mutex<Option<OcrEngine>> = Mutex::new(None);

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Recognition {
    pub(crate) text: String,
    pub(crate) init_ms: u128,
    pub(crate) recognize_ms: u128,
}

pub(crate) fn recognize(model_dir: &Path, image: &[u8]) -> Result<Recognition, &'static str> {
    if image.is_empty() || image.len() > MAX_BYTES {
        return Err("验证码图像无效");
    }
    let rgb = image::load_from_memory(image)
        .map_err(|_| "无法解码图像")?
        .into_rgb8();
    let started = Instant::now();
    let outcome = (|| {
        let mut guard = ENGINE.lock().map_err(|_| "识别器不可用")?;
        let init_ms = if guard.is_none() {
            *guard = Some(load(model_dir)?);
            started.elapsed().as_millis()
        } else {
            0
        };
        let engine = guard.as_ref().ok_or("识别器不可用")?;
        let recognize_started = Instant::now();
        let text = read(engine, &rgb)?;
        let recognize_ms = recognize_started.elapsed().as_millis();
        if text.is_empty() {
            return Err("未能识别图像文字");
        }
        Ok(Recognition {
            text,
            init_ms,
            recognize_ms,
        })
    })();
    release();
    outcome
}

pub(crate) fn release() {
    if let Ok(mut guard) = ENGINE.lock() {
        *guard = None;
    }
}

#[cfg(test)]
pub(crate) fn loaded() -> bool {
    ENGINE.lock().map(|guard| guard.is_some()).unwrap_or(false)
}

pub(crate) fn model_dir(resource_dir: Option<&Path>) -> PathBuf {
    if let Some(dir) = resource_dir {
        let bundled = dir.join("ocr");
        if bundled.join("text-detection.onnx").is_file() {
            return bundled;
        }
        let nested = dir.join("resources").join("ocr");
        if nested.join("text-detection.onnx").is_file() {
            return nested;
        }
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/ocr")
}

fn load(model_dir: &Path) -> Result<OcrEngine, &'static str> {
    let detection = Model::load_file(model_dir.join("text-detection.onnx"))
        .map_err(|_| "无法加载文字检测模型")?;
    let recognition = Model::load_file(model_dir.join("text-recognition.onnx"))
        .map_err(|_| "无法加载文字识别模型")?;
    OcrEngine::new(OcrEngineParams {
        detection_model: Some(detection),
        recognition_model: Some(recognition),
        ..Default::default()
    })
    .map_err(|_| "无法初始化本地识别器")
}

fn read(engine: &OcrEngine, rgb: &image::RgbImage) -> Result<String, &'static str> {
    let source =
        ImageSource::from_bytes(rgb.as_raw(), rgb.dimensions()).map_err(|_| "图像尺寸无效")?;
    let input = engine
        .prepare_input(source)
        .map_err(|_| "无法准备识别输入")?;
    engine
        .get_text(&input)
        .map(|text| text.split_whitespace().collect::<String>())
        .map_err(|_| "识别失败")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_an_independent_sample_and_releases_the_engine() {
        assert!(!loaded());
        let image = include_bytes!("ocr-sample.png");
        let result = recognize(&model_dir(None), image).expect("sample recognition");
        assert_eq!(result.text, "A1B2");
        assert!(!loaded());
        assert!(recognize(&model_dir(None), &[]).is_err());
        assert!(recognize(&model_dir(None), b"not-an-image").is_err());
        assert!(!loaded());
    }
}
