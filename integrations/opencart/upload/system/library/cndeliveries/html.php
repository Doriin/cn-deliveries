<?php
namespace Cndeliveries;

/**
 * Places the CN Deliveries panel in the rendered admin order page. Plain PHP, no OpenCart classes.
 */
class Html {
	/**
	 * Inserts $panel right before the panel that holds the order history (id="history").
	 * When the page markup is different (another admin theme), it goes before the footer, then before </body>,
	 * then at the end.
	 */
	public static function inject($page, $panel) {
		$page = (string)$page;
		$panel = (string)$panel;

		if (preg_match('/<div\b[^>]*\bid\s*=\s*["\']history["\']/i', $page, $match, PREG_OFFSET_CAPTURE)) {
			$before = substr($page, 0, $match[0][1]);

			if (preg_match_all('/<div\b[^>]*\bclass\s*=\s*["\'](?:[^"\']*\s)?panel(?:\s[^"\']*)?["\'][^>]*>/i', $before, $panels, PREG_OFFSET_CAPTURE)) {
				$last = end($panels[0]);

				return substr($page, 0, $last[1]) . $panel . "\n" . substr($page, $last[1]);
			}
		}

		$wrapped = '<div class="container-fluid">' . $panel . '</div>' . "\n";

		$position = stripos($page, '<footer');

		if ($position === false) {
			$position = strripos($page, '</body>');
		}

		if ($position !== false) {
			return substr($page, 0, $position) . $wrapped . substr($page, $position);
		}

		return $page . $wrapped;
	}
}
