/// 密码加密与系统密钥依赖尚未批准安装。在此之前拒绝保存或回读任何密码。
pub(crate) fn has_password() -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn does_not_report_a_stored_password_without_os_keys() {
        assert!(!has_password());
    }
}
