<?php
/**
 * @author CN Deliveries
 */
if (!defined('_PS_VERSION_')) {
    exit;
}

class CnDeliveriesApiException extends Exception
{
    /** @var int */
    private $httpStatus;

    /** @var string */
    private $errorCode;

    /**
     * @param string $message
     * @param int $httpStatus 0 when no HTTP answer was received
     * @param string $errorCode API error code, or network, redirect, badResponse, notConfigured
     */
    public function __construct($message, $httpStatus = 0, $errorCode = '')
    {
        parent::__construct((string) $message, (int) $httpStatus);
        $this->httpStatus = (int) $httpStatus;
        $this->errorCode = (string) $errorCode;
    }

    /**
     * @return int
     */
    public function getHttpStatus()
    {
        return $this->httpStatus;
    }

    /**
     * @return string
     */
    public function getErrorCode()
    {
        return $this->errorCode;
    }
}
