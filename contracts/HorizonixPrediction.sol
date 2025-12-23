// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64, euint8, ebool, externalEuint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title HorizonixPrediction
/// @notice Encrypted daily price predictions with FHEVM
contract HorizonixPrediction is ZamaEthereumConfig {
    enum Token {
        ETH,
        BTC,
        SOL
    }

    struct Prediction {
        euint64 price;
        euint8 direction;
        uint256 stake;
        uint32 day;
        bool claimed;
        bool exists;
    }

    mapping(uint8 => mapping(uint32 => uint64)) private dailyPrices;
    mapping(uint8 => mapping(uint32 => bool)) private priceRecorded;
    mapping(uint8 => uint32) private lastPriceDay;
    mapping(address => mapping(uint8 => mapping(uint32 => Prediction))) private predictions;
    mapping(address => euint64) private points;

    address public owner;

    event DailyPriceUpdated(uint8 indexed token, uint32 indexed day, uint64 price);
    event PredictionPlaced(address indexed user, uint8 indexed token, uint32 indexed day, uint256 stake);
    event PredictionClaimed(address indexed user, uint8 indexed token, uint32 indexed day, uint256 stake);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event Withdrawn(address indexed recipient, uint256 amount);

    error NotOwner();
    error InvalidToken();
    error InvalidStake();
    error PriceAlreadySet();
    error PriceMissing();
    error PredictionMissing();
    error PredictionAlreadyClaimed();
    error PredictionAlreadyExists();

    modifier onlyOwner() {
        if (msg.sender != owner) {
            revert NotOwner();
        }
        _;
    }

    constructor() {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "New owner is zero");
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    function setDailyPrice(uint8 token, uint64 price) external onlyOwner {
        if (token > uint8(Token.SOL)) {
            revert InvalidToken();
        }

        uint32 day = _currentDay();
        if (priceRecorded[token][day]) {
            revert PriceAlreadySet();
        }

        dailyPrices[token][day] = price;
        priceRecorded[token][day] = true;
        lastPriceDay[token] = day;

        emit DailyPriceUpdated(token, day, price);
    }

    function placePrediction(
        uint8 token,
        externalEuint64 price,
        externalEuint8 direction,
        bytes calldata inputProof
    ) external payable {
        if (token > uint8(Token.SOL)) {
            revert InvalidToken();
        }

        if (msg.value == 0 || msg.value > type(uint64).max) {
            revert InvalidStake();
        }

        uint32 targetDay = _currentDay() + 1;
        Prediction storage prediction = predictions[msg.sender][token][targetDay];
        if (prediction.exists) {
            revert PredictionAlreadyExists();
        }

        prediction.price = FHE.fromExternal(price, inputProof);
        prediction.direction = FHE.fromExternal(direction, inputProof);
        prediction.stake = msg.value;
        prediction.day = targetDay;
        prediction.claimed = false;
        prediction.exists = true;

        FHE.allowThis(prediction.price);
        FHE.allow(prediction.price, msg.sender);
        FHE.allowThis(prediction.direction);
        FHE.allow(prediction.direction, msg.sender);

        emit PredictionPlaced(msg.sender, token, targetDay, msg.value);
    }

    function claimPrediction(uint8 token, uint32 day) external {
        if (token > uint8(Token.SOL)) {
            revert InvalidToken();
        }

        Prediction storage prediction = predictions[msg.sender][token][day];
        if (!prediction.exists) {
            revert PredictionMissing();
        }
        if (prediction.claimed) {
            revert PredictionAlreadyClaimed();
        }
        if (!priceRecorded[token][day]) {
            revert PriceMissing();
        }

        euint64 actualPrice = FHE.asEuint64(dailyPrices[token][day]);
        ebool higher = FHE.gt(actualPrice, prediction.price);
        ebool lower = FHE.lt(actualPrice, prediction.price);
        ebool dirHigher = FHE.eq(prediction.direction, FHE.asEuint8(1));
        ebool dirLower = FHE.eq(prediction.direction, FHE.asEuint8(2));
        ebool correct = FHE.or(FHE.and(higher, dirHigher), FHE.and(lower, dirLower));

        euint64 reward = FHE.select(correct, FHE.asEuint64(uint64(prediction.stake)), FHE.asEuint64(0));
        points[msg.sender] = FHE.add(points[msg.sender], reward);

        FHE.allowThis(points[msg.sender]);
        FHE.allow(points[msg.sender], msg.sender);

        prediction.claimed = true;

        emit PredictionClaimed(msg.sender, token, day, prediction.stake);
    }

    function withdraw(address payable recipient, uint256 amount) external onlyOwner {
        require(recipient != address(0), "Recipient is zero");
        require(amount <= address(this).balance, "Amount exceeds balance");
        recipient.transfer(amount);
        emit Withdrawn(recipient, amount);
    }

    function getDailyPrice(uint8 token, uint32 day) external view returns (uint64) {
        if (token > uint8(Token.SOL)) {
            revert InvalidToken();
        }
        return dailyPrices[token][day];
    }

    function isPriceRecorded(uint8 token, uint32 day) external view returns (bool) {
        if (token > uint8(Token.SOL)) {
            revert InvalidToken();
        }
        return priceRecorded[token][day];
    }

    function getLatestPrice(uint8 token) external view returns (uint64 price, uint32 day, bool isSet) {
        if (token > uint8(Token.SOL)) {
            revert InvalidToken();
        }
        uint32 latestDay = lastPriceDay[token];
        return (dailyPrices[token][latestDay], latestDay, priceRecorded[token][latestDay]);
    }

    function getPrediction(
        address user,
        uint8 token,
        uint32 day
    )
        external
        view
        returns (euint64 price, euint8 direction, uint256 stake, bool claimed, bool exists)
    {
        if (token > uint8(Token.SOL)) {
            revert InvalidToken();
        }
        Prediction storage prediction = predictions[user][token][day];
        return (prediction.price, prediction.direction, prediction.stake, prediction.claimed, prediction.exists);
    }

    function getPoints(address user) external view returns (euint64) {
        return points[user];
    }

    function getCurrentDay() external view returns (uint32) {
        return _currentDay();
    }

    function _currentDay() internal view returns (uint32) {
        return uint32(block.timestamp / 1 days);
    }
}
