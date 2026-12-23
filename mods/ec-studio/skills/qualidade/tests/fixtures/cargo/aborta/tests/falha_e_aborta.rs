#[test]
fn a_falha() {
    panic!("antes")
}

#[test]
fn z_aborta() {
    std::thread::sleep(std::time::Duration::from_millis(300));
    std::process::abort()
}
