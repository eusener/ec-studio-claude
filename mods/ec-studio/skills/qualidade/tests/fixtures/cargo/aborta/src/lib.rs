/// ```
/// assert!(true);
/// ```
/// ```compile_fail
/// let x: i32 = "a";
/// ```
/// ```should_panic
/// panic!();
/// ```
/// ```no_run
/// loop {}
/// ```
/// ```ignore
/// x
/// ```
pub fn a() {}

#[test]
fn aborta() {
    std::thread::sleep(std::time::Duration::from_millis(300));
    std::process::abort()
}

#[test]
fn passa_antes() {}
