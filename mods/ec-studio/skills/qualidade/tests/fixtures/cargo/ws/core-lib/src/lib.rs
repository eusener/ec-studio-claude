pub mod calc;
pub mod fila;

/// ```
/// assert_eq!(core_lib::dobro(2), 4);
/// ```
pub fn dobro(x: i32) -> i32 {
    x * 2
}

/// ```
/// assert_eq!(core_lib::triplo(2), 5);
/// ```
pub fn triplo(x: i32) -> i32 {
    x * 3
}

#[cfg(test)]
mod tests {
    #[test]
    fn raiz() {}
}
