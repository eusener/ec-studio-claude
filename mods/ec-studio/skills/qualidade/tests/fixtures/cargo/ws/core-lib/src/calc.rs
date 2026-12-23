/// ```
/// assert_eq!(core_lib::calc::soma(1, 2), 3);
/// ```
pub fn soma(a: i32, b: i32) -> i32 {
    a + b
}

pub fn nunca() -> i32 {
    7
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn soma_certa() {
        assert_eq!(soma(1, 2), 3);
    }

    #[test]
    fn soma_errada() {
        println!("test outro ... ok");
        assert_eq!(soma(1, 2), 4, "conta errada");
    }

    #[test]
    fn soma_errada_nao() {}

    #[test]
    #[ignore = "lento"]
    fn pulado() {}

    #[test]
    #[should_panic(expected = "x")]
    fn panico() {
        panic!("x")
    }
}
