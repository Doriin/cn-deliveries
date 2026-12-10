<?php
namespace Cndeliveries;

/**
 * An error answered by the CN Deliveries API, or a failure to reach it.
 * The message is the API's own English text when there is one.
 */
class ApiError extends \Exception {
	private $status;
	private $errorCode;

	public function __construct($message, $status = 0, $errorCode = '') {
		parent::__construct((string)$message);

		$this->status = (int)$status;
		$this->errorCode = (string)$errorCode;
	}

	/** HTTP status, 0 when the API could not be reached. */
	public function getStatus() {
		return $this->status;
	}

	/** The API error key (invalidKey, invalidPhone, tooLateToChange...) or a local one. */
	public function getErrorCode() {
		return $this->errorCode;
	}
}
